"""Minimal federated-learning prototype for the Privacy Vault.

Purpose: test the *mechanics* that the FL plan depends on, before the full build.

It is deliberately small and dependency-light (numpy only):
  - deterministic synthetic data with per-profile (non-IID) skew
  - a linear model trained with mini-batch SGD
  - sample-weighted FedAvg
  - baselines: local-only, pooled least-squares ceiling
  - a strict wire-frame codec (the "only model updates cross" rule)
  - role-based evidence projection (admin PC vs node vs public spectator)

Nothing here touches real vault data, crypto, or the backend.
"""

from __future__ import annotations

import hashlib
import json
import math
from dataclasses import dataclass
from typing import Any, Iterable, Sequence

import numpy as np

FEATURES: tuple[str, ...] = (
    "category_sensitivity",
    "active_shares_count",
    "age_retention_ratio",
    "classification_mismatch",
    "has_long_expiry_share",
)

FRAME_LIMIT = 2048
ABS_LIMIT = 1000.0


# --------------------------------------------------------------------------
# Deterministic data
# --------------------------------------------------------------------------

@dataclass(frozen=True)
class Profile:
    name: str
    rows: int
    sens_mu: float      # category sensitivity, 0..1
    share_mu: float     # mean active shares
    age_mu: float       # mean age / retention ratio
    mismatch_p: float
    long_p: float


PROFILES: dict[str, Profile] = {
    # Bank: sensitive documents, few shares, young files.
    "bank": Profile("bank", 500, 0.82, 0.6, 0.25, 0.10, 0.05),
    # Hospital: sensitive and old, some long-lived shares.
    "hospital": Profile("hospital", 500, 0.74, 1.1, 0.95, 0.15, 0.25),
    # Mobile: low-sensitivity, heavily shared, old, often mismatched.
    "mobile": Profile("mobile", 500, 0.34, 3.4, 1.30, 0.30, 0.45),
}


@dataclass
class Dataset:
    x: np.ndarray          # (n, 5) normalized features
    y: np.ndarray          # (n,) noisy label in 0..1 (what training sees)
    y_clean: np.ndarray    # (n,) rule score / 100 (the real target)
    age: np.ndarray | None = None  # raw age/retention ratio (test only)

    def __len__(self) -> int:
        return int(self.x.shape[0])


def rule_score(
    sens: float, shares: int, age_ratio: float, mismatch: int, long_expiry: int
) -> float:
    """The handbook rule engine (0..100), used to label synthetic rows."""
    s = min(shares, 5) / 5.0
    a = min(age_ratio, 1.5) / 1.5
    score = 40.0 * sens + 15.0 * s + 10.0 * a + 15.0 * mismatch + 20.0 * long_expiry
    return float(min(100.0, max(0.0, score)))


def _stream(name: str) -> int:
    return int.from_bytes(hashlib.sha256(name.encode()).digest()[:4], "big")


def generate(profile: Profile, n: int, stream: str, noise_sigma: float = 0.05) -> Dataset:
    """Deterministic rows for (profile, n, stream). Same inputs -> same rows."""
    rng = np.random.default_rng(_stream(f"{profile.name}:{stream}"))
    sens = np.clip(rng.normal(profile.sens_mu, 0.12, n), 0.0, 1.0)
    shares = np.clip(rng.poisson(profile.share_mu, n), 0, 12)
    age = np.clip(rng.gamma(profile.age_mu * 2.0, 0.5, n), 0.0, 3.0)
    mismatch = (rng.random(n) < profile.mismatch_p).astype(float)
    long_exp = (rng.random(n) < profile.long_p).astype(float)

    x = np.column_stack(
        [
            sens,
            np.minimum(shares, 5) / 5.0,
            np.minimum(age, 1.0),
            mismatch,
            long_exp,
        ]
    )
    clean = np.array(
        [rule_score(float(s), int(c), float(a), int(m), int(l)) for s, c, a, m, l in
         zip(sens, shares, age, mismatch, long_exp)],
        dtype=float,
    ) / 100.0
    noisy = np.clip(clean + rng.normal(0.0, noise_sigma, n), 0.0, 1.0)
    return Dataset(x=x, y=noisy, y_clean=clean, age=age)


def split(profiles: Sequence[str], rows: int = 500, test_rows: int = 250):
    """Train partitions (one per profile) + a shared held-out test set."""
    train = {p: generate(PROFILES[p], rows, "train") for p in profiles}
    test_parts = [generate(PROFILES[p], test_rows, "test") for p in profiles]
    test = Dataset(
        x=np.vstack([t.x for t in test_parts]),
        y=np.concatenate([t.y for t in test_parts]),
        y_clean=np.concatenate([t.y_clean for t in test_parts]),
    )
    return train, test


# --------------------------------------------------------------------------
# Model
# --------------------------------------------------------------------------

@dataclass
class Model:
    w: np.ndarray
    b: float

    def predict(self, x: np.ndarray) -> np.ndarray:
        return x @ self.w + self.b

    def to_json(self) -> dict[str, Any]:
        return {"w": [float(v) for v in self.w], "b": float(self.b)}

    def digest(self) -> str:
        payload = json.dumps(self.to_json(), sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(payload.encode()).hexdigest()


def train_local(
    data: Dataset,
    epochs: int = 8,
    lr: float = 0.08,
    batch: int = 32,
    seed: int = 0,
    init: "Model | None" = None,
) -> tuple[Model, float]:
    """Mini-batch SGD from ``init`` (or zero). Returns the model and mean loss."""
    w = np.zeros(len(FEATURES)) if init is None else init.w.copy()
    b = 0.0 if init is None else float(init.b)
    n = len(data)
    rng = np.random.default_rng(seed)
    loss = math.nan
    for _ in range(epochs):
        order = rng.permutation(n)
        for start in range(0, n, batch):
            idx = order[start:start + batch]
            xb, yb = data.x[idx], data.y[idx]
            err = xb @ w + b - yb
            loss = float(np.mean(err * err))
            m = len(idx)
            w -= lr * (2.0 / m) * (xb.T @ err)
            b -= lr * (2.0 / m) * float(err.sum())
    return Model(w=w, b=b), (0.0 if math.isnan(loss) else loss)


def fedavg(models: Sequence[Model], counts: Sequence[int]) -> Model:
    """Sample-weighted average of model parameters."""
    if not models:
        raise ValueError("no models to aggregate")
    total = float(sum(counts))
    if total <= 0:
        raise ValueError("total sample count must be positive")
    w = np.zeros(len(FEATURES))
    b = 0.0
    for m, n in zip(models, counts):
        w += (n / total) * m.w
        b += (n / total) * m.b
    return Model(w=w, b=b)


def mae(model: Model, data: Dataset) -> float:
    """Mean absolute error in score points (0..100), against clean labels."""
    return float(np.mean(np.abs(model.predict(data.x) - data.y_clean)) * 100.0)


def r2(model: Model, data: Dataset) -> float:
    pred = model.predict(data.x)
    ss_res = float(np.sum((data.y_clean - pred) ** 2))
    ss_tot = float(np.sum((data.y_clean - data.y_clean.mean()) ** 2))
    return 1.0 - ss_res / ss_tot if ss_tot else 0.0


def high_risk_accuracy(model: Model, data: Dataset, threshold: float = 0.60) -> float:
    pred = model.predict(data.x) >= threshold
    true = data.y_clean >= threshold
    return float(np.mean(pred == true))


# --------------------------------------------------------------------------
# Baselines
# --------------------------------------------------------------------------

def local_only(partitions: dict[str, Dataset], test: Dataset, rounds: int, epochs: int) -> float:
    """Every device trains alone for rounds*epochs and is scored on the test set."""
    scores = []
    for i, data in enumerate(partitions.values()):
        model, _ = train_local(data, epochs=rounds * epochs, seed=i)
        scores.append(mae(model, test))
    return float(np.mean(scores))


def centralized_ceiling(partitions: dict[str, Dataset], test: Dataset) -> tuple[Model, float]:
    """Closed-form least squares on pooled data: the best a linear model can do."""
    x = np.vstack([p.x for p in partitions.values()])
    y = np.concatenate([p.y for p in partitions.values()])
    design = np.column_stack([x, np.ones(len(x))])
    coef, *_ = np.linalg.lstsq(design, y, rcond=None)
    model = Model(w=coef[: len(FEATURES)], b=float(coef[-1]))
    return model, mae(model, test)


# --------------------------------------------------------------------------
# Rounds
# --------------------------------------------------------------------------

@dataclass
class RoundResult:
    round: int
    model: Model
    test_mae: float
    train_loss: float
    participants: int


def run_federated(
    partitions: dict[str, Dataset],
    test: Dataset,
    rounds: int = 15,
    epochs: int = 8,
    lr: float = 0.08,
    quiet: bool = True,
    seed_base: int = 42,
) -> list[RoundResult]:
    """In-process FedAvg loop. Same math the network coordinator will use."""
    model = Model(w=np.zeros(len(FEATURES)), b=0.0)
    history: list[RoundResult] = []
    for r in range(1, rounds + 1):
        models, counts, losses = [], [], []
        for i, (name, data) in enumerate(partitions.items()):
            # True FedAvg: every device starts from the global model.
            seed = _stream(f"{name}:r{r}:{i}:{seed_base}")
            local, loss = train_local(
                data, epochs=epochs, lr=lr, seed=seed, init=model
            )
            models.append(local)
            counts.append(len(data))
            losses.append(loss)
        model = fedavg(models, counts)
        result = RoundResult(
            round=r,
            model=model,
            test_mae=mae(model, test),
            train_loss=float(np.mean(losses)),
            participants=len(models),
        )
        history.append(result)
        if not quiet:
            print(
                f"round {r:2d} | mae {result.test_mae:6.3f} | "
                f"train_loss {result.train_loss:.5f} | nodes {result.participants}"
            )
    return history


# --------------------------------------------------------------------------
# Wire protocol (the "only model updates cross" rule)
# --------------------------------------------------------------------------

class FrameError(ValueError):
    pass


MESSAGE_TYPES = {
    "hello": {"code", "profile", "client_kind"},
    "welcome": {"session_id", "node_id", "profile", "rounds", "epochs"},
    "round_start": {"session_id", "round", "w", "b"},
    "update": {"session_id", "node_id", "round", "w", "n"},
    "round_done": {"session_id", "round", "model_sha256", "nodes"},
    "receipt": {"session_id", "round", "received", "sha256"},
}

_SECRET_KEYS = {"rows", "data", "features", "records", "samples", "labels", "x", "y"}


def _check_finite(values: Iterable[Any], where: str) -> None:
    for v in values:
        if not isinstance(v, (int, float)) or isinstance(v, bool):
            raise FrameError(f"{where}: not a number: {v!r}")
        if not math.isfinite(float(v)):
            raise FrameError(f"{where}: non-finite value")
        if abs(float(v)) > ABS_LIMIT:
            raise FrameError(f"{where}: value out of bounds")


def encode(msg: dict[str, Any]) -> bytes:
    """Encode and validate. The size check happens before JSON parsing on decode."""
    body = json.dumps(msg, sort_keys=True, separators=(",", ":"), allow_nan=False)
    raw = body.encode()
    if len(raw) > FRAME_LIMIT:
        raise FrameError(f"frame too large: {len(raw)} > {FRAME_LIMIT}")
    return raw


def decode(raw: bytes) -> dict[str, Any]:
    if len(raw) > FRAME_LIMIT:
        raise FrameError(f"frame too large: {len(raw)} > {FRAME_LIMIT}")
    try:
        msg = json.loads(raw.decode())
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise FrameError(f"not JSON: {exc}") from exc
    if not isinstance(msg, dict):
        raise FrameError("frame is not an object")

    mtype = msg.get("type")
    if mtype not in MESSAGE_TYPES:
        raise FrameError(f"unknown type: {mtype!r}")

    allowed = MESSAGE_TYPES[mtype]
    extra = set(msg) - allowed - {"type"}
    if extra & _SECRET_KEYS:
        raise FrameError(f"record-shaped payload rejected: {sorted(extra & _SECRET_KEYS)}")
    if extra:
        raise FrameError(f"unexpected fields: {sorted(extra)}")

    if mtype == "update":
        w = msg.get("w")
        if not isinstance(w, list) or len(w) != len(FEATURES):
            raise FrameError(f"w must be a list of {len(FEATURES)} numbers")
        _check_finite(w, "w")
        n = msg.get("n")
        if not isinstance(n, int) or isinstance(n, bool) or not (1 <= n <= 100_000):
            raise FrameError(f"n out of range: {n!r}")
        rnd = msg.get("round")
        if not isinstance(rnd, int) or rnd < 1:
            raise FrameError(f"round out of range: {rnd!r}")
        if not isinstance(msg.get("node_id"), str) or len(msg["node_id"]) > 64:
            raise FrameError("bad node_id")

    for key in ("w",):
        if key in msg and mtype == "round_start":
            _check_finite(msg[key], key)
            if len(msg[key]) != len(FEATURES):
                raise FrameError("round_start w has the wrong length")

    return msg


def update_frame(session_id: str, node_id: str, round_no: int, model: Model, n: int) -> dict:
    return {
        "type": "update",
        "session_id": session_id,
        "node_id": node_id,
        "round": round_no,
        "w": [round(float(v), 12) for v in model.w],
        "n": int(n),
    }


# --------------------------------------------------------------------------
# Evidence scope: who is allowed to see what
# --------------------------------------------------------------------------

@dataclass
class EvidenceEvent:
    """One observable event, before role projection."""
    type: str
    round: int
    node_id: str
    profile: str
    w: list[float] | None = None
    b: float | None = None
    n: int | None = None
    bytes_in: int = 0
    sha256: str = ""
    model_sha256: str = ""
    nodes: int = 0
    mae: float | None = None


def project(role: str, event: EvidenceEvent) -> dict[str, Any] | None:
    """Return the version of the event this role may see, or None to hide it.

    admin  : the head PC. Sees per-device updates ("weights received") and receipts.
    node   : a training device. Sees only its own receipt, never another node's update.
    public : spectators. Sees round-level aggregates only, never per-node weights.
    """
    if role == "admin":
        if event.type == "update_received":
            return {
                "type": "update_received",
                "round": event.round,
                "node_id": event.node_id,
                "profile": event.profile,
                "w": event.w,
                "b": event.b,
                "n": event.n,
                "bytes": event.bytes_in,
                "sha256": event.sha256,
            }
        if event.type == "round_done":
            return {
                "type": "round_done",
                "round": event.round,
                "model_sha256": event.model_sha256,
                "nodes": event.nodes,
                "mae": event.mae,
            }
        return None

    if role == "node":
        if event.type == "own_receipt":
            return {"type": "receipt", "round": event.round, "received": True, "sha256": event.sha256}
        if event.type == "round_start":
            return {"type": "round_start", "round": event.round, "w": event.w, "b": event.b}
        return None

    if role == "public":
        if event.type == "round_done":
            return {
                "type": "round_done",
                "round": event.round,
                "model_sha256": event.model_sha256,
                "nodes": event.nodes,
                "mae": event.mae,
            }
        return None

    raise ValueError(f"unknown role: {role}")
