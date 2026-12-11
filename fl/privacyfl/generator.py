"""Deterministic synthetic data generator (FL_ARCHITECTURE.md 5.2-5.6)."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

import numpy as np

from .policy import AGE_CAP, CATEGORIES, W_CAT, org_score
from .prng import gaussian_uv, mulberry32, stream_seed
from .profiles import PROFILES, Profile


@dataclass(frozen=True)
class Dataset:
    x: np.ndarray  # (n, 5) features
    y: np.ndarray  # (n,) target in 0..1
    age_raw: np.ndarray
    category: np.ndarray
    share_count: np.ndarray
    mismatch: np.ndarray
    long_expiry: np.ndarray
    profile: str

    def __len__(self) -> int:
        return int(self.x.shape[0])


def _pick(probs: Iterable[float], u: float) -> int:
    acc = 0.0
    last = 0
    for i, p in enumerate(probs):
        acc += p
        last = i
        if u < acc:
            return i
    return last


def generate(
    profile: Profile, n: int, purpose: str, session_seed: int = 42
) -> Dataset:
    """Generate exactly ``n`` rows. Seven draws per row, always all seven."""
    rng = mulberry32(stream_seed(session_seed, profile.name, purpose))
    xs: list[tuple[float, float, float, float, float]] = []
    ys: list[float] = []
    ages: list[float] = []
    cats: list[int] = []
    shares: list[int] = []
    misses: list[float] = []
    longs: list[float] = []

    for _ in range(n):
        u_cat = rng()
        u_share = rng()
        u_age = rng()
        u_mis = rng()
        u_exp = rng()
        u_n1 = rng()
        u_n2 = rng()

        cat_idx = _pick(profile.mix, u_cat)
        category = CATEGORIES[cat_idx]
        w_cat = W_CAT[category]

        share_count = _pick(profile.share_probs, u_share)
        age_raw = AGE_CAP * (u_age ** profile.k)
        mismatch = 1.0 if u_mis < profile.p_mis else 0.0
        long_expiry = 1.0 if (share_count > 0 and u_exp < profile.p_long) else 0.0

        noise = gaussian_uv(u_n1, u_n2) * profile.sigma
        score = org_score(
            w_cat=w_cat,
            share_count=share_count,
            age_raw=age_raw,
            mismatch=mismatch,
            long_expiry=long_expiry,
            noise=noise,
            mult=profile.multipliers,
        )

        xs.append(
            (
                w_cat,
                min(share_count, 5) / 5.0,
                min(age_raw, AGE_CAP),
                mismatch,
                long_expiry,
            )
        )
        ys.append(score / 100.0)
        ages.append(age_raw)
        cats.append(cat_idx)
        shares.append(share_count)
        misses.append(mismatch)
        longs.append(long_expiry)

    return Dataset(
        x=np.asarray(xs, dtype=float),
        y=np.asarray(ys, dtype=float),
        age_raw=np.asarray(ages, dtype=float),
        category=np.asarray(cats, dtype=int),
        share_count=np.asarray(shares, dtype=int),
        mismatch=np.asarray(misses, dtype=float),
        long_expiry=np.asarray(longs, dtype=float),
        profile=profile.name,
    )


def _slice(ds: Dataset, start: int, stop: int) -> Dataset:
    return Dataset(
        x=ds.x[start:stop],
        y=ds.y[start:stop],
        age_raw=ds.age_raw[start:stop],
        category=ds.category[start:stop],
        share_count=ds.share_count[start:stop],
        mismatch=ds.mismatch[start:stop],
        long_expiry=ds.long_expiry[start:stop],
        profile=ds.profile,
    )


def concat(parts: Iterable[Dataset], name: str = "pooled") -> Dataset:
    parts = list(parts)
    return Dataset(
        x=np.vstack([p.x for p in parts]),
        y=np.concatenate([p.y for p in parts]),
        age_raw=np.concatenate([p.age_raw for p in parts]),
        category=np.concatenate([p.category for p in parts]),
        share_count=np.concatenate([p.share_count for p in parts]),
        mismatch=np.concatenate([p.mismatch for p in parts]),
        long_expiry=np.concatenate([p.long_expiry for p in parts]),
        profile=name,
    )


def split_profile(profile: Profile, session_seed: int = 42) -> tuple[Dataset, Dataset]:
    """Train = first n_train rows of stream ``data``; val = the rest."""
    data = generate(profile, profile.n_train + profile.n_val, "data", session_seed)
    train = _slice(data, 0, profile.n_train)
    val = _slice(data, profile.n_train, profile.n_train + profile.n_val)
    return train, val


def build_test(
    profiles: Iterable[str], session_seed: int = 42, per_profile: int = 250
) -> Dataset:
    """Global oracle test set: ``per_profile`` rows per profile from stream ``test``."""
    parts = [generate(PROFILES[p], per_profile, "test", session_seed) for p in profiles]
    return concat(parts, name="test")
