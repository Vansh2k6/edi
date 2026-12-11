"""Strict frame validation tests (FL_ARCHITECTURE.md 7.2)."""

from __future__ import annotations

import json

import pytest

from privacyfl.protocol import FrameError, Update, UpdateMetrics, decode, encode


def _update(**overrides) -> dict:
    base = {
        "type": "update",
        "round": 1,
        "w": [0.1, 0.2, 0.3, 0.4, 0.5],
        "b": 0.1,
        "n": 100,
        "metrics": {"train_loss": 0.01, "global_mae_on_local_val": 2.0},
    }
    base.update(overrides)
    return base


def test_update_round_trips() -> None:
    raw = encode(_update())
    msg = decode(raw)
    assert isinstance(msg, Update)
    assert msg.round == 1
    assert msg.n == 100


def test_encode_of_model_object() -> None:
    msg = Update(
        type="update",
        round=2,
        w=[0, 0, 0, 0, 0],
        b=0.0,
        n=10,
        metrics=UpdateMetrics(train_loss=0.0, global_mae_on_local_val=0.0),
    )
    assert decode(encode(msg)).round == 2


def test_oversize_frame_rejected_before_parsing() -> None:
    raw = b'{"type":"update","pad":"' + b"a" * 4000 + b'"}'
    with pytest.raises(FrameError, match="too large"):
        decode(raw)


def test_extra_field_rejected() -> None:
    with pytest.raises(FrameError, match="Extra"):
        decode(json.dumps(_update(note="hi")).encode())


def test_record_shaped_payload_rejected() -> None:
    with pytest.raises(FrameError):
        decode(json.dumps(_update(rows=[[0.1, 0.2]])).encode())


@pytest.mark.parametrize(
    "w",
    [
        [0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 6.0],
        [0, 0, 0, 0, float("nan")],
        [0, 0, 0, 0, float("inf")],
        [0, 0, 0, 0, "x"],
    ],
)
def test_bad_weight_vectors_rejected(w) -> None:
    with pytest.raises(FrameError):
        decode(json.dumps(_update(w=w)).encode())


@pytest.mark.parametrize("n", [0, -1, 100001, True, "5"])
def test_bad_counts_rejected(n) -> None:
    with pytest.raises(FrameError):
        decode(json.dumps(_update(n=n)).encode())


@pytest.mark.parametrize("round_no", [0, -3])
def test_bad_round_rejected(round_no) -> None:
    with pytest.raises(FrameError):
        decode(json.dumps(_update(round=round_no)).encode())


def test_bad_b_rejected() -> None:
    with pytest.raises(FrameError):
        decode(json.dumps(_update(b=99.0)).encode())


def test_unknown_type_rejected() -> None:
    with pytest.raises(FrameError, match="unknown type"):
        decode(b'{"type":"nope"}')


def test_bad_profile_rejected() -> None:
    bad = {
        "type": "hello",
        "code": "ABC",
        "profile": "unknown",
        "client_kind": "python",
        "n_train": 10,
        "proto_version": 1,
    }
    with pytest.raises(FrameError):
        encode(bad)


def test_error_message_length_capped() -> None:
    with pytest.raises(FrameError):
        encode({"type": "error", "code": "X", "message": "a" * 200})


def test_data_event_round_trips_and_is_strict() -> None:
    from privacyfl.protocol import DATA_EVENT_KINDS, DataEvent

    for kind in DATA_EVENT_KINDS:
        msg = decode(encode({"type": "data_event", "kind": kind}))
        assert isinstance(msg, DataEvent)
        assert msg.kind == kind
    with pytest.raises(FrameError):
        decode(json.dumps({"type": "data_event", "kind": "upload", "file": "x.pdf"}).encode())
    with pytest.raises(FrameError):
        encode({"type": "data_event", "kind": "steal"})
    with pytest.raises(FrameError):
        encode({"type": "data_event"})


def test_vault_client_kind_accepted() -> None:
    msg = decode(
        encode(
            {
                "type": "hello",
                "code": "ABCD1234",
                "profile": "bank",
                "client_kind": "vault",
                "n_train": 480,
                "proto_version": 1,
            }
        )
    )
    assert msg.client_kind == "vault"
    with pytest.raises(FrameError):
        encode(
            {
                "type": "hello",
                "code": "ABCD1234",
                "profile": "bank",
                "client_kind": "evil",
                "n_train": 480,
                "proto_version": 1,
            }
        )
