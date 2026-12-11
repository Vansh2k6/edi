"""Transfer ledger chain tests (FL_ARCHITECTURE.md 8.5)."""

from __future__ import annotations

import json

from privacyfl.ledger import Ledger, main, verify_chain


def _ledger() -> Ledger:
    ledger = Ledger({"profiles": ["bank", "hospital"], "rounds": 2, "seed": 42})
    ledger.append({"dir": "out", "round": 1, "node_id": "bank-1", "w": [0, 0, 0, 0, 0], "b": 0.0})
    ledger.append(
        {"dir": "in", "round": 1, "node_id": "bank-1", "w": [1, 2, 3, 4, 5], "b": 0.1, "n": 480}
    )
    ledger.append(
        {"dir": "in", "round": 1, "node_id": "hospital-1", "w": [5, 4, 3, 2, 1], "b": 0.2, "n": 320}
    )
    return ledger


def test_chain_builds_and_verifies() -> None:
    ledger = _ledger()
    ok, broken = verify_chain(ledger.entries)
    assert ok and broken is None
    assert ledger.entries[0]["prev"] == "0" * 64


def test_tamper_detected_at_right_index() -> None:
    ledger = _ledger()
    ledger.entries[2]["w"][0] = 999
    ok, broken = verify_chain(ledger.entries)
    assert not ok
    assert broken == 2


def test_tamper_hash_detected() -> None:
    ledger = _ledger()
    ledger.entries[1]["hash"] = "0" * 64
    ok, broken = verify_chain(ledger.entries)
    assert not ok
    assert broken == 1


def test_cli_verify_round_trip(tmp_path) -> None:
    ledger = _ledger()
    path = tmp_path / "ledger.json"
    path.write_text(json.dumps(ledger.to_json()), encoding="utf-8")
    assert main(["verify", str(path)]) == 0

    data = json.loads(path.read_text("utf-8"))
    data["entries"][1]["b"] = 99.0
    path.write_text(json.dumps(data), encoding="utf-8")
    assert main(["verify", str(path)]) == 1


def test_empty_ledger_fails_cli(tmp_path) -> None:
    path = tmp_path / "empty.json"
    path.write_text(json.dumps({"entries": [], "head": "0" * 64}), encoding="utf-8")
    assert main(["verify", str(path)]) == 1


def test_browser_download_preserves_hash_bytes_and_rejects_tampering(tmp_path) -> None:
    from privacyfl.artifact import canonical_json_bytes

    ledger = _ledger()
    data = ledger.to_json()
    data["canonical_bodies"] = [
        canonical_json_bytes({k: v for k, v in entry.items() if k != "hash"}).decode()
        for entry in data["entries"]
    ]
    # JSON.stringify in a browser renders 0.0 as 0, but the hashed bytes survive.
    data["entries"][1]["b"] = 0
    path = tmp_path / "browser-ledger.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    assert main(["verify", str(path)]) == 0
    data["entries"][1]["b"] = False
    path.write_text(json.dumps(data), encoding="utf-8")
    assert main(["verify", str(path)]) == 1
    data["entries"][1]["b"] = 99
    path.write_text(json.dumps(data), encoding="utf-8")
    assert main(["verify", str(path)]) == 1
