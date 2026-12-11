"""Server-side projection property tests (FL_ARCHITECTURE.md 10.1)."""

from __future__ import annotations

import json

import pytest

from privacyfl.projection import Event, project_admin, project_node, project_public

ADMIN_EVENTS = [
    Event("session_created", {"config": {"rounds": 15}, "status": "created", "secret": "x"}),
    Event("session_started", {"config": {}, "status": "running"}),
    Event("session_done", {"status": "done", "ledger_head": "abc"}),
    Event("session_aborted", {"status": "aborted", "ledger_head": "abc"}),
    Event("node_joined", {"node_id": "bank-1", "profile": "bank", "client_kind": "python", "n_train": 480}),
    Event("node_left", {"node_id": "bank-1", "profile": "bank", "client_kind": "python"}),
    Event("weights_out", {"round": 1, "node_id": "bank-1", "w": [0, 0, 0, 0, 0], "b": 0.0,
                          "model_sha256": "h", "bytes": 100, "ledger_i": 1, "raw": "{}"}),
    Event("weights_in", {"round": 1, "node_id": "bank-1", "w": [1, 2, 3, 4, 5], "b": 0.1,
                         "n": 480, "metrics": {}, "bytes": 120, "frame_sha256": "f",
                         "delta_norm": 0.4, "checks": {}, "ledger_i": 2, "raw": "{}"}),
    Event("aggregated", {"round": 1, "w": [0, 0, 0, 0, 0], "b": 0.0, "contributors": 3,
                         "model_sha256": "m", "fedavg_check": {"match": True}}),
    Event("metrics", {"round": 1, "global": {}, "baselines": {}, "per_node": {}, "ceiling_weights": []}),
    Event("node_timeout", {"round": 2, "node_id": "bank-1", "code": "TIMEOUT", "bytes": 0}),
    Event("round_skipped", {"round": 2, "node_id": "", "code": "SKIP", "bytes": 0}),
    Event("violation", {"round": 2, "node_id": "bank-1", "code": "SCHEMA", "bytes": 10}),
]

FORBIDDEN_PUBLIC = {"w", "b", "n", "node_id", "raw", "profile"}


@pytest.mark.parametrize("event", ADMIN_EVENTS)
def test_public_projection_never_leaks(event: Event) -> None:
    view = project_public(event)
    if view is None:
        return
    assert not (set(view) & FORBIDDEN_PUBLIC), set(view) & FORBIDDEN_PUBLIC
    text = json.dumps(view)
    assert "bank-1" not in text


@pytest.mark.parametrize(
    "event_type",
    ["weights_in", "weights_out", "aggregated", "metrics", "node_joined", "node_left",
     "node_timeout", "round_skipped", "violation"],
)
def test_node_never_receives_other_events(event_type: str) -> None:
    event = next(e for e in ADMIN_EVENTS if e.type == event_type)
    assert project_node(event, "bank-1") is None


def test_node_round_start_has_global_weights() -> None:
    event = Event("round_start", {"round": 1, "w": [0.1, 0.2, 0.3, 0.4, 0.5], "b": 0.0,
                                  "model_sha256": "m", "hparams": {}})
    view = project_node(event, "bank-1")
    assert view is not None
    assert view["w"] == [0.1, 0.2, 0.3, 0.4, 0.5]
    assert "raw" not in view


def test_receipt_is_scoped_to_its_node() -> None:
    event = Event("receipt", {"node_id": "bank-1", "round": 1, "update_sha256": "h",
                              "bytes": 100, "n_floats": 6, "payload_class": "model_parameters",
                              "checks": {}, "accepted": True})
    assert project_node(event, "bank-1") is not None
    assert project_node(event, "hospital-1") is None


def test_admin_sees_received_weights() -> None:
    event = next(e for e in ADMIN_EVENTS if e.type == "weights_in")
    view = project_admin(event)
    assert view is not None
    assert view["w"] == [1, 2, 3, 4, 5]
    assert view["n"] == 480
    assert "secret" not in view


def test_public_round_done_shape() -> None:
    event = Event("round_done", {"round": 3, "rounds_total": 15, "model_sha256": "abc",
                                 "node_count": 3, "global": {"mae": 1.0}, "w": [1, 2, 3, 4, 5]})
    view = project_public(event)
    assert view == {
        "type": "round_done",
        "round": 3,
        "rounds_total": 15,
        "model_sha256": "abc",
        "node_count": 3,
        "global": {"mae": 1.0},
    }


@pytest.mark.parametrize("fn", [project_admin, project_public])
def test_unknown_event_type_projects_to_none(fn) -> None:
    assert fn(Event("nope", {"w": [1, 2, 3, 4, 5]})) is None


def test_unknown_event_type_node_none() -> None:
    assert project_node(Event("nope", {"node_id": "bank-1"}), "bank-1") is None


LIVE_EVENTS = [
    Event("data_event", {"node_id": "bank-1", "profile": "bank", "kind": "upload",
                         "t": "2026-12-11T00:00:00Z", "w": [1, 2, 3, 4, 5], "n": 480}),
    Event("round_trigger", {"round": 1, "trigger": "data_event", "node_id": "bank-1",
                            "w": [1, 2, 3, 4, 5]}),
    Event("rate_limited", {"node_id": "bank-1", "code": "RATE_LIMITED"}),
]


@pytest.mark.parametrize("event", LIVE_EVENTS)
def test_live_events_never_reach_node_or_public(event: Event) -> None:
    assert project_node(event, "bank-1") is None
    assert project_node(event, "hospital-1") is None
    assert project_public(event) is None


def test_live_events_reach_admin_with_exact_fields() -> None:
    adm = project_admin(LIVE_EVENTS[0])
    assert adm == {"type": "data_event", "node_id": "bank-1", "profile": "bank",
                   "kind": "upload", "t": "2026-12-11T00:00:00Z"}
    adm = project_admin(LIVE_EVENTS[1])
    assert adm == {"type": "round_trigger", "round": 1, "trigger": "data_event",
                   "node_id": "bank-1"}
    adm = project_admin(LIVE_EVENTS[2])
    assert adm == {"type": "rate_limited", "node_id": "bank-1", "code": "RATE_LIMITED"}
