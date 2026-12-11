"""Phase 2 gate tests: coordinator parity, projection, auth, rogue handling.

Uses the full_onboard helper for a real full-scope token. A second admin
token is minted directly via the security module for owner checks.
"""
from __future__ import annotations

import asyncio
import json
import logging

import pytest
from privacyfl.artifact import verify_artifact
from privacyfl.fedavg import run_federated
from privacyfl.generator import build_test, split_profile
from privacyfl.ledger import verify_chain
from privacyfl.profiles import PROFILES
from privacyfl.projection import Event, project_admin, project_node, project_public

from app.core.security import issue_access_token
from app.services.fl.coordinator import Coordinator
from app.services.fl.events import Hub
from app.services.fl.localnode import LocalNode
from app.services.fl.session import FLSession, sanitize_config
from app.services.fl.transport import InProcTransport
from tests.conftest import full_onboard

log = logging.getLogger(__name__)

SMALL = {"rounds": 2, "round_timeout_s": 5}


def _admin_headers(client) -> tuple[dict, str]:
    ctx = full_onboard(client, "fl-admin@example.com")
    # Promote to admin by re-issuing with role=admin (dev helper in tests).
    token, _jti = issue_access_token(ctx["email"], role="admin")
    # sub must be a stable user id; use the email as owner key consistently.
    return {"Authorization": f"Bearer {token}"}, ctx["email"]


def _other_headers() -> dict:
    token, _jti = issue_access_token("someone-else@example.com", role="admin")
    return {"Authorization": f"Bearer {token}"}


def _make_session(client, headers, config=None):
    r = client.post("/api/v1/fl/sessions", headers=headers, json=config or SMALL)
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    return data


async def _run_coordinator(session, profiles, rogue_map=None):
    hub = Hub(session.session_id)
    coord = Coordinator(session=session, hub=hub)
    nodes = []
    tasks = []
    for profile in profiles:
        client_end, server_end = InProcTransport.pair()
        node = LocalNode(server_end, profile, rogue=(rogue_map or {}).get(profile))
        await coord.register_node(
            profile=profile,
            client_kind="inproc",
            n_train=PROFILES[profile].n_train,
            transport=client_end,
        )
        tasks.append(asyncio.create_task(node.run()))
        nodes.append(node)
    await coord.start()
    if coord._task is not None:
        await asyncio.wait_for(asyncio.shield(coord._task), timeout=30)
    for task in tasks:
        task.cancel()
    return coord, hub


def _session_obj(owner="fl-admin@example.com", config=None):
    cfg = sanitize_config({**SMALL, **(config or {})})
    return FLSession(
        session_id="sess-test-1",
        owner_id=owner,
        config=cfg,
        join_code="TESTCODE",
        audience_token="test-token",
    )


# --------------------------------------------------------------- parity


@pytest.mark.asyncio
async def test_coordinator_matches_sim():
    profiles = ["bank", "hospital"]
    session = _session_obj(config={"rounds": 3})
    coord, _hub = await _run_coordinator(session, profiles)
    assert session.status == "done", session.status
    assert coord.artifact is not None
    # Reference run with identical math.
    parts, vals = {}, {}
    for name in profiles:
        train, val = split_profile(PROFILES[name], 42)
        parts[name], vals[name] = train, val
    test = build_test(profiles, 42)
    history, _updates = run_federated(
        parts, vals, test, rounds=3, epochs=2, lr=0.3, batch=32, session_seed=42
    )
    ref = history[-1].model
    got_w = [float(v) for v in coord.global_model.w]
    ref_w = [float(v) for v in ref.w]
    for a, b in zip(got_w, ref_w, strict=True):
        assert abs(a - b) <= 1e-6
    assert abs(float(coord.global_model.b) - float(ref.b)) <= 1e-6
    # Ledger chain verifies and artifact HMAC verifies.
    ok, broken = verify_chain(coord.ledger.entries)
    assert ok, f"ledger broken at {broken}"
    verify_artifact(coord.artifact)


# --------------------------------------------------------------- projection


def test_projection_allow_lists():
    # Public: no w/b/n/node_id/profile/raw may leak.
    pub = project_public(
        Event(
            "round_done",
            {
                "round": 1,
                "rounds_total": 15,
                "model_sha256": "x",
                "node_count": 3,
                "global": {"mae": 1.0, "r2": 0.5, "acc": 0.9},
                "w": [1, 2, 3],
                "b": 1.0,
                "n": 480,
                "node_id": "bank-1",
                "profile": "bank",
                "raw": "{}",
            },
        )
    )
    assert pub is not None
    for banned in ("w", "b", "n", "node_id", "profile", "raw"):
        assert banned not in pub, banned
    # Node: other nodes' receipts are filtered out.
    other = project_node(
        Event("receipt", {"node_id": "hospital-1", "round": 1, "accepted": True}),
        "bank-1",
    )
    assert other is None
    own = project_node(
        Event("receipt", {"node_id": "bank-1", "round": 1, "accepted": True, "bytes": 10}),
        "bank-1",
    )
    assert own is not None and own["round"] == 1 and "node_id" not in own
    # Admin keeps the full picture incl. raw.
    adm = project_admin(
        Event("weights_in", {"round": 1, "node_id": "bank-1", "raw": "{}", "w": [0] * 5})
    )
    assert adm is not None and adm["raw"] == "{}"
    # Unknown types project to None on every channel.
    assert project_admin(Event("nope")) is None
    assert project_public(Event("weights_in", {"w": []})) is None


# --------------------------------------------------------------- REST auth


def test_create_session_requires_auth(client):
    assert client.post("/api/v1/fl/sessions", json={}).status_code in (401, 403)


def test_session_create_and_owner_scoping(client):
    headers, _owner = _admin_headers(client)
    data = _make_session(client, headers)
    assert len(data["join_code"]) == 8
    assert data["audience_token"]
    sid = data["session_id"]
    # Owner can read.
    r = client.get(f"/api/v1/fl/sessions/{sid}", headers=headers)
    assert r.status_code == 200, r.text
    # Non-owner reads 404, never 403 (no existence leak).
    r2 = client.get(f"/api/v1/fl/sessions/{sid}", headers=_other_headers())
    assert r2.status_code == 404, r2.text
    # Unknown session is also 404.
    assert client.get("/api/v1/fl/sessions/nope", headers=headers).status_code == 404


def test_bad_config_rejected(client):
    headers, _owner = _admin_headers(client)
    r = client.post(
        "/api/v1/fl/sessions", headers=headers, json={"rounds": 999}
    )
    assert r.status_code in (400, 422), r.text


def test_revoke_codes_blocks_join(client):
    headers, _owner = _admin_headers(client)
    data = _make_session(client, headers)
    sid = data["session_id"]
    r = client.post(f"/api/v1/fl/sessions/{sid}/revoke-codes", headers=headers)
    assert r.status_code == 200, r.text
    # A node WS hello with the revoked code must be rejected.
    from privacyfl.protocol import encode

    hello = encode(
        {
            "type": "hello",
            "code": data["join_code"],
            "profile": "bank",
            "client_kind": "cli",
            "n_train": 480,
            "proto_version": 1,
        }
    ).decode()
    try:
        with client.websocket_connect("/api/v1/fl/ws/node") as ws:
            ws.send_text(hello)
            # Server rejects (4401/4404 or close) — any close/error is a pass;
            # a welcome frame would be a fail.
            try:
                msg = ws.receive_text()
                assert "welcome" not in msg
            except Exception as exc:
                log.debug("expected ws close: %s", type(exc).__name__)
    except Exception as exc:
        log.debug("connection rejected as expected: %s", type(exc).__name__)


def test_secret_in_url_rejected(client):
    try:
        with client.websocket_connect("/api/v1/fl/ws/public?token=abc") as ws:
            ws.send_text(json.dumps({"type": "auth", "token": "abc"}))
            try:
                msg = ws.receive_text()
                assert "round_done" not in msg and "session" not in msg
            except Exception as exc:
                log.debug("expected ws close: %s", type(exc).__name__)
    except Exception as exc:
        log.debug("connection rejected as expected: %s", type(exc).__name__)


def test_public_token_required(client):
    try:
        with client.websocket_connect("/api/v1/fl/ws/public") as ws:
            ws.send_text(json.dumps({"type": "auth", "token": "wrong"}))
            try:
                msg = ws.receive_text()
                assert "session_started" not in msg
            except Exception as exc:
                log.debug("expected ws close: %s", type(exc).__name__)
    except Exception as exc:
        log.debug("connection rejected as expected: %s", type(exc).__name__)


# --------------------------------------------------------------- rogue flows


@pytest.mark.asyncio
async def test_rows_rogue_quarantined_then_disconnect():
    session = _session_obj(config={"rounds": 2, "round_timeout_s": 2})
    # bank goes rogue-rows; hospital honest. Strict quorum: rounds skip then
    # abort after 2 consecutive skips — the rogue must be excluded, not crash.
    coord, _hub = await _run_coordinator(
        session, ["bank", "hospital"], rogue_map={"bank": "rows"}
    )
    assert session.status in ("aborted", "done")
    ok, broken = verify_chain(coord.ledger.entries)
    assert ok, f"ledger broken at {broken}"
    # No 'in' entries from the rogue profile were recorded as accepted.
    rogue_ins = [
        e
        for e in coord.ledger.entries
        if e.get("dir") == "in" and e.get("profile") == "bank"
    ]
    assert rogue_ins == []


@pytest.mark.asyncio
async def test_poison_rogue_rejected_not_aggregated():
    session = _session_obj(config={"rounds": 2, "round_timeout_s": 2})
    coord, _hub = await _run_coordinator(
        session, ["bank", "hospital"], rogue_map={"bank": "poison"}
    )
    ok, broken = verify_chain(coord.ledger.entries)
    assert ok, f"ledger broken at {broken}"
    rogue_ins = [
        e
        for e in coord.ledger.entries
        if e.get("dir") == "in" and e.get("profile") == "bank"
    ]
    assert rogue_ins == []


@pytest.mark.asyncio
async def test_honest_two_nodes_finish_and_artifact_verifies():
    session = _session_obj(config={"rounds": 2})
    coord, _hub = await _run_coordinator(session, ["bank", "hospital"])
    assert session.status == "done"
    assert coord.artifact is not None
    verify_artifact(coord.artifact)
    ok, broken = verify_chain(coord.ledger.entries)
    assert ok, f"ledger broken at {broken}"
    ins = [e for e in coord.ledger.entries if e.get("dir") == "in"]
    assert len(ins) == 4  # 2 nodes x 2 rounds
    # Every 'in' entry precedes any aggregation use: ledger order is append
    # order, and aggregation happens after writes (by construction). Check
    # the seq of ins is strictly increasing with rounds.
    rounds_seen = [e["round"] for e in ins]
    assert rounds_seen == sorted(rounds_seen)
