"""Core math, determinism and Gate G1 ratio tests."""

from __future__ import annotations

import numpy as np
import pytest

from privacyfl.artifact import model_sha256
from privacyfl.baselines import closed_form_ceiling, local_only
from privacyfl.fedavg import run_federated, weighted_average
from privacyfl.generator import build_test, split_profile
from privacyfl.metrics import high_risk_accuracy, mae_points, r2_score
from privacyfl.model import LinearModel, train_local
from privacyfl.prng import mulberry32, stream_seed
from privacyfl.profiles import PROFILES

NAMES = ["bank", "hospital", "mobile"]


def _split():
    parts = {}
    vals = {}
    for name in NAMES:
        train, val = split_profile(PROFILES[name], 42)
        parts[name] = train
        vals[name] = val
    return parts, vals, build_test(NAMES, 42)


def test_fedavg_is_sample_weighted() -> None:
    a = LinearModel([1, 0, 0, 0, 0], 2.0)
    b = LinearModel([3, 0, 0, 0, 0], 6.0)
    out = weighted_average([a, b], [100, 300])
    assert out.w[0] == pytest.approx(2.5)  # 0.25*1 + 0.75*3
    assert out.b == pytest.approx(5.0)


def test_fedavg_single_node_is_identity() -> None:
    a = LinearModel(np.arange(5, dtype=float), 0.5)
    out = weighted_average([a], [500])
    assert np.allclose(out.w, a.w)
    assert out.b == pytest.approx(0.5)


def test_fedavg_rejects_empty() -> None:
    with pytest.raises(ValueError):
        weighted_average([], [])


def test_metrics_on_known_inputs() -> None:
    assert mae_points(np.array([0.0]), np.array([1.0])) == pytest.approx(100.0)
    assert r2_score(np.array([0.0, 1.0]), np.array([0.0, 1.0])) == pytest.approx(1.0)
    assert high_risk_accuracy(np.array([0.7, 0.2]), np.array([0.8, 0.1])) == pytest.approx(1.0)


def test_training_returns_finite_loss() -> None:
    train, val = split_profile(PROFILES["hospital"], 42)
    result = train_local(
        train, val, epochs=4, lr=0.1, batch=32,
        next_unit=mulberry32(stream_seed(42, "hospital", "x")),
    )
    assert result.train_loss >= 0.0
    assert result.n == len(train)


def test_same_seed_same_model_hash() -> None:
    parts, vals, test = _split()
    first, _ = run_federated(parts, vals, test, rounds=3, epochs=2, lr=0.3, session_seed=42)
    second, _ = run_federated(parts, vals, test, rounds=3, epochs=2, lr=0.3, session_seed=42)
    assert model_sha256(first[-1].model.w, first[-1].model.b) == model_sha256(
        second[-1].model.w, second[-1].model.b
    )


def test_gate_g1_2_and_g1_3() -> None:
    """Federated beats local-only and stays within 1.15x of the ceiling."""
    parts, vals, test = _split()
    local_mean, _ = local_only(parts, test, rounds=15, epochs=2, lr=0.3)
    _, ceiling = closed_form_ceiling(parts, test)
    history, _ = run_federated(parts, vals, test, rounds=15, epochs=2, lr=0.3)
    federated = history[-1].test_mae
    assert federated <= 0.80 * local_mean, f"{federated:.3f} vs local {local_mean:.3f}"
    assert federated <= 1.15 * ceiling, f"{federated:.3f} vs ceiling {ceiling:.3f}"


def test_gate_g1_5_age_cap_regression() -> None:
    parts = {}
    for name in NAMES:
        train, _ = split_profile(PROFILES[name], 42)
        parts[name] = train
    test = build_test(NAMES, 42)
    model, _ = closed_form_ceiling(parts, test)
    errors = np.abs(model.predict(test.x) - test.y) * 100.0
    old = test.age_raw > 1.0
    young = ~old
    assert old.any() and young.any()
    assert abs(errors[old].mean() - errors[young].mean()) <= 0.5
