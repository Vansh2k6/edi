"""Sample-weighted FedAvg and the in-process federation loop (6.3)."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from .generator import Dataset
from .metrics import high_risk_accuracy, mae_points, r2_score
from .model import LinearModel, train_local
from .prng import mulberry32, stream_seed


@dataclass
class RoundResult:
    round: int
    model: LinearModel
    test_mae: float
    r2: float
    high_risk_acc: float
    train_loss: float
    participants: int


@dataclass
class UpdateRecord:
    round: int
    node_id: str
    profile: str
    w: list[float]
    b: float
    n: int
    train_loss: float
    global_mae_on_local_val: float
    delta_norm: float


def weighted_average(
    models: Sequence[LinearModel], counts: Sequence[int]
) -> LinearModel:
    """w = sum(n_i * w_i) / sum(n_i), per parameter."""
    if not models:
        raise ValueError("no models to aggregate")
    total = float(sum(counts))
    if total <= 0:
        raise ValueError("total sample count must be positive")
    w = np.zeros(5)
    b = 0.0
    for model, n in zip(models, counts):
        w += (n / total) * model.w
        b += (n / total) * model.b
    return LinearModel(w, b)


def run_federated(
    partitions: dict[str, Dataset],
    vals: dict[str, Dataset],
    test: Dataset,
    *,
    rounds: int = 15,
    epochs: int = 2,
    lr: float = 0.1,
    batch: int = 32,
    session_seed: int = 42,
) -> tuple[list[RoundResult], list[UpdateRecord]]:
    """In-process FedAvg loop; same math the coordinator will use."""
    global_model = LinearModel.zeros()
    history: list[RoundResult] = []
    updates: list[UpdateRecord] = []

    for r in range(1, rounds + 1):
        models: list[LinearModel] = []
        counts: list[int] = []
        losses: list[float] = []
        for name, data in partitions.items():
            next_unit = mulberry32(stream_seed(session_seed, name, f"train_r{r}"))
            result = train_local(
                data,
                vals[name],
                epochs=epochs,
                lr=lr,
                batch=batch,
                next_unit=next_unit,
                init=global_model,
            )
            delta = float(np.linalg.norm(result.model.w - global_model.w))
            updates.append(
                UpdateRecord(
                    round=r,
                    node_id=f"{name}-1",
                    profile=name,
                    w=[float(v) for v in result.model.w],
                    b=float(result.model.b),
                    n=result.n,
                    train_loss=result.train_loss,
                    global_mae_on_local_val=result.global_mae_on_local_val,
                    delta_norm=delta,
                )
            )
            models.append(result.model)
            counts.append(result.n)
            losses.append(result.train_loss)

        global_model = weighted_average(models, counts)
        pred = global_model.predict(test.x)
        history.append(
            RoundResult(
                round=r,
                model=global_model,
                test_mae=mae_points(pred, test.y),
                r2=r2_score(pred, test.y),
                high_risk_acc=high_risk_accuracy(pred, test.y),
                train_loss=float(np.mean(losses)),
                participants=len(models),
            )
        )

    return history, updates


def honest_delta_norms(
    partitions: dict[str, Dataset],
    vals: dict[str, Dataset],
    *,
    rounds: int = 3,
    epochs: int = 2,
    lr: float = 0.1,
    batch: int = 32,
    session_seed: int = 42,
) -> tuple[list[float], list[float]]:
    """Honest update deltas: ||w_i - w_global||_2 and |b_i - b_global| per update."""
    global_model = LinearModel.zeros()
    w_norms: list[float] = []
    b_deltas: list[float] = []

    for r in range(1, rounds + 1):
        models: list[LinearModel] = []
        counts: list[int] = []
        for name, data in partitions.items():
            next_unit = mulberry32(stream_seed(session_seed, name, f"train_r{r}"))
            result = train_local(
                data,
                vals[name],
                epochs=epochs,
                lr=lr,
                batch=batch,
                next_unit=next_unit,
                init=global_model,
            )
            w_norms.append(float(np.linalg.norm(result.model.w - global_model.w)))
            b_deltas.append(abs(float(result.model.b - global_model.b)))
            models.append(result.model)
            counts.append(result.n)
        global_model = weighted_average(models, counts)

    return w_norms, b_deltas
