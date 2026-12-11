"""Linear model and local SGD (FL_ARCHITECTURE.md 6.1-6.2)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from .generator import Dataset
from .metrics import mae_points
from .prng import shuffle

FEATURE_COUNT = 5


class LinearModel:
    """``y_hat = w . x + b``."""

    __slots__ = ("b", "w")

    def __init__(self, w, b) -> None:
        self.w = np.asarray(w, dtype=float).copy()
        self.b = float(b)

    @classmethod
    def zeros(cls) -> LinearModel:
        return cls(np.zeros(FEATURE_COUNT), 0.0)

    def predict(self, x: np.ndarray) -> np.ndarray:
        return x @ self.w + self.b

    def to_json(self) -> dict:
        return {"coef": [float(v) for v in self.w], "intercept": self.b}


@dataclass
class TrainResult:
    model: LinearModel
    n: int
    train_loss: float
    global_mae_on_local_val: float


def mse(model: LinearModel, data: Dataset) -> float:
    err = model.predict(data.x) - data.y
    return float(np.mean(err * err))


def train_local(
    train: Dataset,
    val: Dataset,
    *,
    epochs: int = 2,
    lr: float = 0.1,
    batch: int = 32,
    next_unit: Callable[[], float],
    init: LinearModel | None = None,
) -> TrainResult:
    """Mini-batch SGD from ``init`` (or zero). Val MAE is measured before training."""
    w = np.zeros(FEATURE_COUNT) if init is None else init.w.copy()
    b = 0.0 if init is None else float(init.b)
    global_mae_on_val = mae_points(LinearModel(w, b).predict(val.x), val.y)

    n = len(train)
    for _ in range(epochs):
        order = shuffle(next_unit, list(range(n)))
        for start in range(0, n, batch):
            idx = order[start : start + batch]
            xb = train.x[idx]
            yb = train.y[idx]
            err = xb @ w + b - yb
            m = len(idx)
            w = w - lr * (2.0 / m) * (xb.T @ err)
            b = b - lr * (2.0 / m) * float(err.sum())

    model = LinearModel(w, b)
    return TrainResult(
        model=model,
        n=n,
        train_loss=mse(model, train),
        global_mae_on_local_val=global_mae_on_val,
    )
