"""Synthetic org profiles (FL_ARCHITECTURE.md 5.4)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass

from .policy import Multipliers


@dataclass(frozen=True)
class Profile:
    name: str
    n_train: int
    n_val: int
    mix: tuple[float, float, float, float, float]  # Id, Fin, Med, Loc, Comm
    share_probs: tuple[float, float, float, float, float, float]  # counts 0..5
    k: float
    p_mis: float
    p_long: float
    sigma: float
    multipliers: Multipliers


PROFILES: Mapping[str, Profile] = {
    "bank": Profile(
        "bank", 480, 120,
        (0.20, 0.60, 0.02, 0.08, 0.10),
        (0.35, 0.30, 0.20, 0.08, 0.04, 0.03),
        1.5, 0.05, 0.15, 4.0,
        Multipliers(1.0, 0.915, 1.085, 1.17, 1.0, 4.0),
    ),
    "hospital": Profile(
        "hospital", 320, 80,
        (0.10, 0.05, 0.75, 0.05, 0.05),
        (0.55, 0.25, 0.12, 0.05, 0.02, 0.01),
        0.8, 0.08, 0.10, 5.0,
        Multipliers(1.17, 1.0, 0.915, 1.0, 1.255, 2.0),
    ),
    "gov": Profile(
        "gov", 240, 60,
        (0.70, 0.10, 0.05, 0.10, 0.05),
        (0.20, 0.25, 0.25, 0.15, 0.08, 0.07),
        1.0, 0.12, 0.30, 6.0,
        Multipliers(0.915, 1.255, 1.0, 0.83, 1.085, 8.0),
    ),
    "mobile": Profile(
        "mobile", 640, 160,
        (0.05, 0.10, 0.02, 0.43, 0.40),
        (0.10, 0.15, 0.20, 0.20, 0.15, 0.20),
        2.0, 0.20, 0.40, 8.0,
        Multipliers(0.83, 1.17, 0.915, 1.255, 0.745, 6.0),
    ),
}

PROFILE_NAMES: tuple[str, ...] = tuple(PROFILES)
