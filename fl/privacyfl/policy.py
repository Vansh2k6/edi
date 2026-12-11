"""Risk policy for the synthetic generator (FL_ARCHITECTURE.md 5.1, 5.5)."""

from __future__ import annotations

from dataclasses import dataclass

FEATURES: tuple[str, ...] = (
    "category_sensitivity",
    "active_shares_count",
    "age_retention_ratio",
    "classification_mismatch",
    "has_long_expiry_share",
)

CATEGORIES: tuple[str, ...] = (
    "Identity",
    "Financial",
    "Medical",
    "Location",
    "Communication",
)

# Category sensitivity, 0..1.
W_CAT: dict[str, float] = {
    "Identity": 1.0,
    "Medical": 1.0,
    "Financial": 0.85,
    "Location": 0.6,
    "Communication": 0.6,
}

# The label and the feature both cap age at 1.5 (fix in 1.1).
AGE_CAP = 1.5


def share_score(count: int) -> float:
    """S(count): 0 -> 0, 1 -> 0.5, 2-4 -> 1.0, 5+ -> 2.0."""
    if count <= 0:
        return 0.0
    if count == 1:
        return 0.5
    if count <= 4:
        return 1.0
    return 2.0


def global_rule_score(
    *,
    w_cat: float,
    share_count: int,
    age_raw: float,
    mismatch: float,
    long_expiry: float,
) -> float:
    """Handbook 17.2 reference rule, 0..100 (unused as a label, kept for checks)."""
    s = share_score(int(share_count))
    a = min(float(age_raw), AGE_CAP)
    score = 40.0 * w_cat + 15.0 * s + 10.0 * a + 15.0 * mismatch + 20.0 * long_expiry
    return min(100.0, score)


@dataclass(frozen=True)
class Multipliers:
    m_cat: float
    m_shares: float
    m_age: float
    m_mis: float
    m_exp: float
    gamma: float


def org_score(
    *,
    w_cat: float,
    share_count: int,
    age_raw: float,
    mismatch: float,
    long_expiry: float,
    noise: float,
    mult: Multipliers,
) -> float:
    """Org-specific label in 0..100 (FL_ARCHITECTURE.md 5.5)."""
    s = share_score(int(share_count))
    a = min(float(age_raw), AGE_CAP)
    c = float(mismatch)
    r = float(long_expiry)
    raw = (
        40.0 * mult.m_cat * w_cat
        + 15.0 * mult.m_shares * s
        + 10.0 * mult.m_age * a
        + 15.0 * mult.m_mis * c
        + 20.0 * mult.m_exp * r
        + mult.gamma * c * r
        + noise
    )
    return max(0.0, min(100.0, raw))
