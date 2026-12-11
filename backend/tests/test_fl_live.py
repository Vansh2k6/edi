"""FL v1.2 Phase C gate tests: live mode, data_event, rate limit, endpoints.

C1: one event -> exactly one round; 10 events in 1 s -> at most one round;
    min_round_interval_s honoured.
C3: data_event / round_trigger / RATE_LIMITED never reach node or public
    channels (projection), and the coordinator enforces the per-node limit.
C4: existing suites stay green (run in CI gates, not here).
"""

from __future__ import annotations

import asyncio
import json

import pytest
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

LIVE = {
    "mode": "live",
    "event_debounce_s": 0.2,
    "min_round_interval_s": 0.5,
    "max_rounds": 5,
    "round_timeout_s": 5,
}


def _admin_headers(client) -> dict:
    ctx = full_onboard(client, "fl-live@example.com")
    token, _jti = issue_access_token(ctx["email"], role="admin")
    return {"Authorization": f"Bearer {token}"}


def _other_headers() -> dict:
    token, _jti = issue_access_token("someone-else@example.com", role="admin")
    return {"Authorization": f"Bearer {token}"}


def _session_obj(config=None):
    cfg = sanitize_config({**LIVE, **(config or {})})
    return FLSession(
        session_id="sess-live-1",
        owner_id="fl-live@example.com",
        config=cfg,
        join_code="TESTCODE",
        audience_token="test-token",
    )


class _Recorder:
    """Captures hub admin/public envelopes for visibility assertions."""

    def __init__(self) -> None:
        self.admin: list[dict] = []
        self.public: list[dict] = []

    async def admin_send(self, text: str) -> None:
        self.admin.append(json.loads(text))

    async def public_send(self, text: str) -> None:
        self.public.append(json.loads(text))

    def types(self, channel: str) -> list[str]:
        return [e["type"] for e in getattr(self, channel)]


async def _setup(config=None):
    session = _session_obj(config)
    hub = Hub(session.session_id)
    rec = _Recorder()
    hub.add_admin(rec.admin_send)
    hub.add_public(rec.public_send)
    coord = Coordinator(session=session, hub=hub)
    nodes: dict[str, LocalNode] = {}
    tasks = []
    for profile in ("bank", "hospital"):
        client_end, server_end = InProcTransport.pair()
        node = LocalNode(server_end, profile)
        await coord.register_node(
            profile=profile,
            client_kind="inproc",
            n_train=PROFILES[profile].n_train,
            transport=client_end,
        )
        tasks.append(asyncio.create_task(node.run()))
        nodes[profile] = node
    await coord.start()
    return session, coord, hub, rec, nodes, tasks


async def _wait_rounds(coord: Coordinator, n: int, timeout: float = 20.0) -> None:
    deadline = asyncio.get_running_loop().time() + timeout
    while coord.current_round < n and asyncio.get_running_loop().time() < deadline:
        await asyncio.sleep(0.05)
    assert coord.current_round >= n, f"only reached round {coord.current_round}"


@pytest.mark.asyncio
async def test_c1_one_event_starts_exactly_one_round():
    session, coord, _hub, rec, nodes, tasks = await _setup()
    try:
        await asyncio.sleep(0.3)
        await nodes["bank"].emit_data_event("upload")
        await _wait_rounds(coord, 1)
        await asyncio.sleep(0.8)
        assert coord.current_round == 1
        triggers = [e for e in rec.admin if e["type"] == "round_trigger"]
        assert len(triggers) == 1
        assert triggers[0]["data"]["trigger"] == "data_event"
        assert triggers[0]["data"]["node_id"] == "bank-1"
        events = [e for e in rec.admin if e["type"] == "data_event"]
        assert len(events) == 1
        assert events[0]["data"]["kind"] == "upload"
        assert events[0]["data"]["profile"] == "bank"
    finally:
        session.status = "aborted"
        coord._abort.set()
        for t in tasks:
            t.cancel()


@pytest.mark.asyncio
async def test_c1_ten_events_in_one_second_at_most_one_round():
    session, coord, _hub, rec, nodes, tasks = await _setup()
    try:
        await asyncio.sleep(0.3)
        await asyncio.gather(*(nodes["bank"].emit_data_event("upload") for _ in range(10)))
        await asyncio.sleep(2.0)
        assert coord.current_round == 1, coord.current_round
        assert len([e for e in rec.admin if e["type"] == "rate_limited"]) >= 1
    finally:
        session.status = "aborted"
        coord._abort.set()
        for t in tasks:
            t.cancel()


@pytest.mark.asyncio
async def test_c1_min_round_interval_honoured():
    session, coord, _hub, rec, nodes, tasks = await _setup(
        {"event_debounce_s": 0.1, "min_round_interval_s": 1.5}
    )
    try:
        await asyncio.sleep(0.3)
        t0 = asyncio.get_running_loop().time()
        await nodes["bank"].emit_data_event("upload")
        await _wait_rounds(coord, 1)
        first_at = asyncio.get_running_loop().time()
        await nodes["bank"].emit_data_event("share")
        await _wait_rounds(coord, 2)
        second_at = asyncio.get_running_loop().time()
        assert second_at - first_at >= 1.2, second_at - first_at
        assert second_at - t0 >= 1.2
    finally:
        session.status = "aborted"
        coord._abort.set()
        for t in tasks:
            t.cancel()


@pytest.mark.asyncio
async def test_c1_manual_run_round_and_stop_builds_signed_artifact():
    session, coord, _hub, rec, _nodes, tasks = await _setup()
    try:
        await asyncio.sleep(0.3)
        assert await coord.request_round("manual") is True
        await _wait_rounds(coord, 1)
        triggers = [e for e in rec.admin if e["type"] == "round_trigger"]
        assert triggers and triggers[0]["data"]["trigger"] == "manual"
        await coord.stop()
        assert session.status == "done"
        assert coord.artifact is not None
        assert coord.artifact["metrics"]["mode"] == "live"
        assert coord.artifact["metrics"]["live_events"] == 0
        assert coord.artifact["metrics"]["vault_nodes"] == []
        from privacyfl.artifact import verify_artifact

        verify_artifact(coord.artifact)
        ok, broken = verify_chain(coord.ledger.entries)
        assert ok, broken
    finally:
        coord._abort.set()
        for t in tasks:
            t.cancel()


@pytest.mark.asyncio
async def test_saved_model_remembers_vault_contributor_after_disconnect():
    _session, coord, _hub, rec, _nodes, tasks = await _setup()
    # LocalNode uses the same update protocol; mark its real connection as a vault client.
    coord.nodes["bank"].client_kind = "vault"
    try:
        await coord.request_round("manual")
        deadline = asyncio.get_running_loop().time() + 10
        while not any(e["type"] == "aggregated" for e in rec.admin):
            assert asyncio.get_running_loop().time() < deadline
            await asyncio.sleep(0.05)
        await coord.remove_node("bank", reason="consent_withdrawn")
        await coord.stop()
        assert coord.artifact["metrics"]["vault_nodes"] == ["bank-1"]
        assert coord.artifact["trained_on"].startswith("vault-metadata-and-synthetic-base:")
    finally:
        coord._abort.set()
        for task in tasks:
            task.cancel()


def test_c3_live_events_never_project_to_node_or_public():
    ev = Event(
        "data_event",
        {
            "node_id": "bank-1",
            "profile": "bank",
            "kind": "upload",
            "t": "2026-12-11T00:00:00Z",
            "w": [1] * 5,
        },
    )
    assert project_node(ev, "bank-1") is None
    assert project_node(ev, "hospital-1") is None
    assert project_public(ev) is None
    adm = project_admin(ev)
    assert adm is not None and adm["kind"] == "upload" and "w" not in adm

    trig = Event(
        "round_trigger", {"round": 1, "trigger": "data_event", "node_id": "bank-1", "w": [1] * 5}
    )
    assert project_node(trig, "bank-1") is None
    assert project_public(trig) is None
    adm = project_admin(trig)
    assert adm is not None and adm["trigger"] == "data_event" and "w" not in adm

    rate = Event("rate_limited", {"node_id": "bank-1", "code": "RATE_LIMITED"})
    assert project_node(rate, "bank-1") is None
    assert project_public(rate) is None
    adm = project_admin(rate)
    assert adm is not None and adm["code"] == "RATE_LIMITED"


@pytest.mark.asyncio
async def test_c3_public_and_node_channels_stay_clean_during_live_round():
    session, coord, hub, rec, nodes, tasks = await _setup()
    try:
        await asyncio.sleep(0.3)
        await nodes["bank"].emit_data_event("upload")
        await _wait_rounds(coord, 1)
        await asyncio.sleep(0.5)
        public_blob = json.dumps(rec.public)
        assert "data_event" not in public_blob
        assert "round_trigger" not in public_blob
        assert "RATE_LIMITED" not in public_blob
        assert "bank-1" not in public_blob
        assert "upload" not in public_blob
    finally:
        session.status = "aborted"
        coord._abort.set()
        for t in tasks:
            t.cancel()


def _make_live_session(client, headers) -> dict:
    r = client.post("/api/v1/fl/sessions", headers=headers, json={"config": LIVE})
    assert r.status_code == 200, r.text
    return r.json()["data"]


def test_new_endpoints_owner_only(client):
    headers = _admin_headers(client)
    data = _make_live_session(client, headers)
    sid = data["session_id"]
    other = _other_headers()
    for path in ("run-round", "stop", "join-code"):
        r = client.post(f"/api/v1/fl/sessions/{sid}/{path}", headers=other)
        assert r.status_code == 404, (path, r.text)
        r = client.post(f"/api/v1/fl/sessions/{sid}/{path}")
        assert r.status_code in (401, 403), (path, r.text)


def test_join_code_regenerates_and_revokes_old(client):
    headers = _admin_headers(client)
    data = _make_live_session(client, headers)
    sid = data["session_id"]
    old_code = data["join_code"]
    r = client.post(f"/api/v1/fl/sessions/{sid}/join-code", headers=headers)
    assert r.status_code == 200, r.text
    new_code = r.json()["data"]["join_code"]
    assert new_code != old_code and len(new_code) == 8
    chk = client.post("/api/v1/fl/join/check", json={"code": old_code})
    assert chk.json()["data"]["valid"] is False
    chk = client.post("/api/v1/fl/join/check", json={"code": new_code})
    assert chk.json()["data"]["valid"] is True


def test_run_round_and_stop_happy_path(client):
    headers = _admin_headers(client)
    data = _make_live_session(client, headers)
    sid = data["session_id"]
    assert (
        client.post(
            f"/api/v1/fl/sessions/{sid}/local-nodes",
            headers=headers,
            json={"profiles": ["bank", "hospital"]},
        ).status_code
        == 200
    )
    r = client.post(f"/api/v1/fl/sessions/{sid}/start", headers=headers)
    assert r.status_code == 200, r.text
    r = client.post(f"/api/v1/fl/sessions/{sid}/run-round", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["queued"] is False or r.json()["data"]["queued"] is True
    r = client.post(f"/api/v1/fl/sessions/{sid}/stop", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["status"] == "done"


def test_start_rejects_an_empty_head_session(client):
    headers = _admin_headers(client)
    data = _make_live_session(client, headers)
    assert (
        client.post(f"/api/v1/fl/sessions/{data['session_id']}/start", headers=headers).status_code
        == 400
    )


def test_run_round_rejected_for_rounds_mode(client):
    headers = _admin_headers(client)
    r = client.post("/api/v1/fl/sessions", headers=headers, json={"config": {"rounds": 2}})
    assert r.status_code == 200, r.text
    sid = r.json()["data"]["session_id"]
    r = client.post(f"/api/v1/fl/sessions/{sid}/run-round", headers=headers)
    assert r.status_code in (400, 422), r.text
