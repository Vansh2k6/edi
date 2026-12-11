"""Metrics on the oracle test set (FL_ARCHITECTURE.md 6.4)."""

from __future__ import annotations

import numpy as np


def mae_points(pred: np.ndarray, target: np.ndarray) -> float:
    """Mean absolute error in score points (0..100)."""
    return float(np.mean(np.abs(np.asarray(pred, dtype=float) - np.asarray(target, dtype=float))) * 100.0)


def r2_score(pred: np.ndarray, target: np.ndarray) -> float:
    pred = np.asarray(pred, dtype=float)
    target = np.asarray(target, dtype=float)
    ss_res = float(np.sum((target - pred) ** 2))
    ss_tot = float(np.sum((target - target.mean()) ** 2))
    return 1.0 - ss_res / ss_tot if ss_tot else 0.0


def high_risk_accuracy(
    pred: np.ndarray, target: np.ndarray, threshold: float = 0.60
) -> float:
    """Accuracy of the ``score >= 60`` decision."""
    pred_bin = np.asarray(pred, dtype=float) >= threshold
    true_bin = np.asarray(target, dtype=float) >= threshold
    return float(np.mean(pred_bin == true_bin))
