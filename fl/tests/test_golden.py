"""Golden-vector tests (FL_ARCHITECTURE.md 5.7)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from privacyfl.artifact import build_artifact
from privacyfl.generator import generate, split_profile
from privacyfl.model import train_local
from privacyfl.policy import org_score
from privacyfl.prng import fnv1a32, mulberry32, stream_seed
from privacyfl.profiles import PROFILES

GOLDEN = json.loads((Path(__file__).resolve().parents[1] / "spec" / "golden.json").read_text("utf-8"))


@pytest.mark.parametrize("text", ["", "abc", "privacyfl", "category_sensitivity", "session|bank|data"])
def test_fnv1a32_matches_golden(text: str) -> None:
    assert fnv1a32(text) == GOLDEN["fnv1a32"][text]


@pytest.mark.parametrize("seed", ["0", "1", "42"])
def test_prng_matches_golden(seed: str) -> None:
    gen = mulberry32(int(seed))
    got = [gen() for _ in range(5)]
    for a, b in zip(got, GOLDEN["prng"][seed]):
        assert a == pytest.approx(b, abs=1e-12)


@pytest.mark.parametrize("name", ["bank", "hospital", "gov", "mobile"])
def test_first_rows_match_golden(name: str) -> None:
    ds = generate(PROFILES[name], 5, "data", 42)
    for i, row in enumerate(GOLDEN["rows"][name]):
        assert list(ds.x[i]) == pytest.approx(row["x"], abs=1e-9)
        assert float(ds.y[i]) == pytest.approx(row["y"], abs=1e-9)
        assert float(ds.age_raw[i]) == pytest.approx(row["age_raw"], abs=1e-9)
        assert int(ds.category[i]) == row["category"]
        assert int(ds.share_count[i]) == row["share_count"]
        assert float(ds.mismatch[i]) == pytest.approx(row["mismatch"], abs=1e-9)
        assert float(ds.long_expiry[i]) == pytest.approx(row["long_expiry"], abs=1e-9)


def test_org_score_matches_golden() -> None:
    for case in GOLDEN["org_score"]:
        inputs = case["inputs"]
        got = org_score(
            w_cat=inputs["w_cat"],
            share_count=inputs["share_count"],
            age_raw=inputs["age_raw"],
            mismatch=float(inputs["mismatch"]),
            long_expiry=float(inputs["long_expiry"]),
            noise=inputs["noise"],
            mult=PROFILES["bank"].multipliers,
        )
        assert got == pytest.approx(case["expected"], abs=1e-9)


def test_one_local_round_matches_golden() -> None:
    train, val = split_profile(PROFILES["bank"], 42)
    gen = mulberry32(stream_seed(42, "bank", "train_r1"))
    result = train_local(train, val, epochs=2, lr=0.1, batch=32, next_unit=gen)
    expected = GOLDEN["local_round"]["bank_r1"]
    assert list(result.model.w) == pytest.approx(expected["w"], abs=1e-8)
    assert result.model.b == pytest.approx(expected["b"], abs=1e-8)
    assert result.n == expected["n"]
    assert result.train_loss == pytest.approx(expected["train_loss"], abs=1e-8)


def test_artifact_content_hash_matches_golden() -> None:
    artifact = build_artifact(
        w=[0.0, 0.0, 0.0, 0.0, 0.0],
        b=0.0,
        version="golden",
        trained_on="synthetic",
        rounds=0,
        seed=42,
        metrics={"mae_points": 0.0, "r2": 0.0, "high_risk_acc": 0.0},
        key=b"golden-test-key",
    )
    assert artifact["content_sha256"] == GOLDEN["artifact_content_sha256"]
    assert artifact["hmac"] == GOLDEN["artifact_hmac"]
