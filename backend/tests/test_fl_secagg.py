"""Phase 5 secagg coordinator tests (moved from fl/tests; need `app`)."""

from __future__ import annotations

import asyncio
import json

import pytest
from privacyfl.ledger import verify_chain
from privacyfl.profiles import PROFILES
from privacyfl.projection import Event, project_admin, project_node, project_public

from app.services.fl.coordinator import Coordinator
from app.services.fl.events import Hub
from app.services.fl.localnode import LocalNode
from app.services.fl.session import FLSession, sanitize_config
from app.services.fl.transport import InProcTransport


async def _run(session, profiles, rogue=None):
    hub = Hub(session.session_id)
    coord = Coordinator(session=session, hub=hub)
    tasks = []
    for profile in profiles:
        client_end, server_end = InProcTransport.pair()
        node = LocalNode(server_end, profile, rogue=(rogue or {}).get(profile))
        await coord.register_node(
            profile=profile,
            client_kind="inproc",
            n_train=PROFILES[profile].n_train,
            transport=client_end,
        )
        tasks.append(asyncio.create_task(node.run()))
    await coord.start()
    if coord._task is not None:
        await asyncio.wait_for(asyncio.shield(coord._task), timeout=60)
    for t in tasks:
        t.cancel()
    return coord


def _session(sid, config):
    cfg = sanitize_config(config)
    return FLSession(
        session_id=sid,
        owner_id="o@x",
        config=cfg,
        join_code="X",
        audience_token="t",
    )


@pytest.mark.asyncio
async def test_coordinator_secagg_full_session_and_no_plain_leak():
    session = _session(
        "sess-secagg", {"rounds": 2, "round_timeout_s": 5, "secagg": True}
    )
    coord = await _run(session, ["bank", "hospital"])
    assert session.status == "done", session.status
    ok, broken = verify_chain(coord.ledger.entries)
    assert ok, broken
    in_entries = [e for e in coord.ledger.entries if e.get("dir") == "in"]
    assert in_entries and all(e.get("secagg") is True for e in in_entries)
    blob = json.dumps(coord.ledger.entries)
    for e in in_entries:
        assert "w" not in e and "b" not in e, e
        assert "masked" in e
    view = project_admin(
        Event(
            "masked_in",
            {"round": 1, "node_id": "bank-1", "masked": [1] * 6, "n": 480, "w": [9] * 5},
        )
    )
    assert view is not None and "w" not in view and "masked" in view
    assert (
        project_node(
            Event("masked_in", {"round": 1, "node_id": "bank-1", "masked": [1] * 6}),
            "hospital-1",
        )
        is None
    )
    assert project_public(Event("masked_in", {"round": 1, "masked": [1] * 6})) is None
    assert "masked_update" not in blob


@pytest.mark.asyncio
async def test_secagg_missing_node_drops_round():
    session = _session(
        "sess-secagg-drop", {"rounds": 2, "round_timeout_s": 2, "secagg": True}
    )
    coord = await _run(session, ["gov", "bank", "hospital"], rogue={"gov": "rows"})
    assert session.status in ("aborted", "done")
    gov_plain = [
        e
        for e in coord.ledger.entries
        if e.get("profile") == "gov" and e.get("dir") == "in" and "w" in e
    ]
    assert gov_plain == []
    ok, broken = verify_chain(coord.ledger.entries)
    assert ok, broken
