"""Baselines for the oracle test set (FL_ARCHITECTURE.md 6.5)."""

from __future__ import annotations

import numpy as np

from .generator import Dataset, concat
from .metrics import mae_points
from .model import LinearModel, train_local
from .prng import mulberry32, stream_seed


def local_only(
    partitions: dict[str, Dataset],
    test: Dataset,
    *,
    rounds: int,
    epochs: int,
    lr: float = 0.1,
    batch: int = 32,
    session_seed: int = 42,
) -> tuple[float, dict[str, float]]:
    """Every device trains alone for rounds*epochs epochs; report mean and per-node."""
    per_node: dict[str, float] = {}
    for name, data in partitions.items():
        next_unit = mulberry32(stream_seed(session_seed, name, "local"))
        result = train_local(
            data,
            data,
            epochs=rounds * epochs,
            lr=lr,
            batch=batch,
            next_unit=next_unit,
        )
        per_node[name] = mae_points(result.model.predict(test.x), test.y)
    mean = float(np.mean(list(per_node.values()))) if per_node else 0.0
    return mean, per_node


def centralised_sgd(
    partitions: dict[str, Dataset],
    test: Dataset,
    *,
    rounds: int,
    epochs: int,
    lr: float = 0.1,
    batch: int = 32,
    session_seed: int = 42,
) -> tuple[LinearModel, float]:
    """SGD on the pooled training data."""
    pooled = concat(partitions.values())
    next_unit = mulberry32(stream_seed(session_seed, "central", "central"))
    result = train_local(
        pooled,
        pooled,
        epochs=rounds * epochs,
        lr=lr,
        batch=batch,
        next_unit=next_unit,
    )
    return result.model, mae_points(result.model.predict(test.x), test.y)


def closed_form_ceiling(
    partitions: dict[str, Dataset], test: Dataset
) -> tuple[LinearModel, float]:
    """Least squares on pooled data: the best this linear model can do."""
    x = np.vstack([p.x for p in partitions.values()])
    y = np.concatenate([p.y for p in partitions.values()])
    design = np.column_stack([x, np.ones(len(x))])
    coef, *_ = np.linalg.lstsq(design, y, rcond=None)
    model = LinearModel(coef[:5], float(coef[-1]))
    return model, mae_points(model.predict(test.x), test.y)
