"""Privacy risk scoring engine (ARCHITECTURE §19, Phase 6).

Pure deterministic rule engine plus optional FL dual-mode preview / demo
dataset so the Risk page can demonstrate Rule vs. FL Model scoring before
the live FL deployment pipeline is wired.
"""
from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.store.container import files
from app.store.container import shares as share_store

W_CAT: dict[str, float] = {
    "Identity": 1.0,
    "Medical": 1.0,
    "Financial": 0.85,
    "Location": 0.6,
    "Communication": 0.6,
    "Other": 0.3,
}

RETENTION_DAYS: dict[str, int] = {
    "Identity": 365,
    "Financial": 730,
    "Medical": 1825,
    "Location": 90,
    "Communication": 180,
}

RECOMMENDATIONS: dict[str, str] = {
    "low": "Vault posture healthy. No immediate action required.",
    "medium": "Review file sharing permissions and verify data retention period.",
    "high": (
        "High exposure risk. Consider revoking unused shares or archiving "
        "sensitive documents."
    ),
    "critical": (
        "Immediate attention required. High-sensitivity document actively exposed "
        "across multiple open shares."
    ),
}

# Demo FL linear model preview matching the 5-feature contract (§19.3).
# Kept separate from `fl/` so the FL team's model work remains independent.
DEMO_FL_MODEL: dict = {
    "version": "fl-demo-preview-v1",
    "model_type": "linear_regression",
    "feature_order": [
        "category_sensitivity",
        "active_shares_count",
        "age_retention_ratio",
        "classification_mismatch",
        "has_long_expiry_share",
    ],
    "coef": [0.38, 0.27, 0.14, 0.15, 0.20],
    "intercept": 0.02,
    "is_demo": True,
    "note": "Simulated FL preview weights shown until a trained FL artifact is deployed.",
}


def share_factor(active_shares: int) -> float:
    """S_active: 0 -> 0.0, 1 -> 0.5, 2..4 -> 1.0, 5+ -> 2.0 (§19.1)."""
    if active_shares <= 0:
        return 0.0
    if active_shares == 1:
        return 0.5
    if active_shares <= 4:
        return 1.0
    return 2.0


def classify_risk(score: float) -> str:
    """Map 0..100 score to category at 30 / 60 / 80 boundaries (§19.2)."""
    if score < 30.0:
        return "low"
    if score < 60.0:
        return "medium"
    if score < 80.0:
        return "high"
    return "critical"


def feature_vector(
    *,
    category: str,
    active_shares: int,
    age_days: float,
    mismatch_flag: bool,
    has_long_expiry_share: bool,
    retention_days: int | None = None,
) -> list[float]:
    """Shared 5-feature vector x (FL v1.2 Phase D, FL-D35).

    Order: [category weight, min(shares, 5)/5, min(age/retention, 1.5),
    mismatch, long expiry]. This one function feeds the risk rule, the
    demo ML preview and GET /fl/vault-rows, so the stored rule score is
    always recomputable from x within 1e-6 (share_factor values 0/0.5/1/2
    all land on the same x[1] buckets 0/0.1/0.2..0.8/1.0).
    """
    ret_days = max(1, retention_days or RETENTION_DAYS.get(category, 365))
    return [
        float(W_CAT.get(category, W_CAT["Other"])),
        min(max(0, active_shares), 5) / 5.0,
        min(1.5, max(0.0, age_days) / ret_days),
        1.0 if mismatch_flag else 0.0,
        1.0 if has_long_expiry_share else 0.0,
    ]


def score_from_features(x: list[float]) -> float:
    """Rule score (0..100, 1dp) recomputed from a feature vector x.

    share_score(bucket) mirrors share_factor: 0->0, 0.2->0.5 (1 share),
    0.4/0.6/0.8->1.0 (2-4 shares), 1.0->2.0 (5+ shares).
    """
    shares = round(x[1] * 5)
    if shares <= 0:
        s_active = 0.0
    elif shares == 1:
        s_active = 0.5
    elif shares <= 4:
        s_active = 1.0
    else:
        s_active = 2.0
    raw = (
        40.0 * x[0]
        + 15.0 * s_active
        + 10.0 * min(1.5, max(0.0, x[2]))
        + 15.0 * (1.0 if x[3] else 0.0)
        + 20.0 * (1.0 if x[4] else 0.0)
    )
    return round(min(100.0, max(0.0, raw)), 1)


def score_rule(
    *,
    category: str,
    active_shares: int,
    age_days: float,
    mismatch_flag: bool,
    has_long_expiry_share: bool,
    retention_days: int | None = None,
) -> dict:
    """Pure deterministic rule engine implementing ARCHITECTURE §19.1–19.2."""
    x = feature_vector(
        category=category,
        active_shares=active_shares,
        age_days=age_days,
        mismatch_flag=mismatch_flag,
        has_long_expiry_share=has_long_expiry_share,
        retention_days=retention_days,
    )
    w_cat, s_active, a_age, c_mismatch, r_expiry = (
        x[0],
        share_factor(active_shares),
        x[2],
        x[3],
        x[4],
    )
    ret_days = max(1, retention_days or RETENTION_DAYS.get(category, 365))
    score = score_from_features(x)
    risk_category = classify_risk(score)
    return {
        "rule_score": score,
        "risk_category": risk_category,
        "recommendation": RECOMMENDATIONS[risk_category],
        "retention_days": ret_days,
        "factors": {
            "category_weight": w_cat,
            "share_factor": s_active,
            "age_ratio": round(a_age, 3),
            "mismatch_flag": int(c_mismatch),
            "long_expiry_flag": int(r_expiry),
        },
    }


def predict_demo_ml_score(
    *,
    category: str,
    active_shares: int,
    age_days: float,
    mismatch_flag: bool,
    has_long_expiry_share: bool,
    retention_days: int | None = None,
) -> float:
    """Evaluate the demo FL linear preview model on normalized [0, 1] features."""
    x = feature_vector(
        category=category,
        active_shares=active_shares,
        age_days=age_days,
        mismatch_flag=mismatch_flag,
        has_long_expiry_share=has_long_expiry_share,
        retention_days=retention_days,
    )
    features = [x[0], x[1], x[2] / 1.5, x[3], x[4]]
    coef = DEMO_FL_MODEL["coef"]
    pred = sum(c * x for c, x in zip(coef, features, strict=True)) + DEMO_FL_MODEL["intercept"]
    return round(min(100.0, max(0.0, pred * 100.0)), 1)


def combine_dual_score(rule_score: float, ml_score: float) -> float:
    """Dual-mode blend: 0.6 * Rule + 0.4 * ML (§19.3)."""
    return round(min(100.0, max(0.0, 0.6 * rule_score + 0.4 * ml_score)), 1)


def _parse_iso(ts: str | None, fallback: datetime) -> datetime:
    if not ts:
        return fallback
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=UTC)
    except ValueError:
        return fallback


def collect_share_stats(owner_id: str, now: datetime | None = None) -> dict[str, dict]:
    """Return {data_id: {'count': int, 'long_expiry': bool}} across active shares."""
    cur = now or datetime.now(UTC)
    now_iso = cur.isoformat()
    long_cutoff = (cur + timedelta(days=30)).isoformat()
    stats: dict[str, dict] = {}
    for s in share_store.list_owned(owner_id):
        if s.get("revoked_at") is not None:
            continue
        expires_at = s.get("expires_at") or ""
        if expires_at <= now_iso:
            continue
        detail = share_store.get_owned(s["share_id"], owner_id)
        if not detail:
            continue
        is_long = expires_at > long_cutoff
        for it in detail.get("items", []):
            did = it["data_id"]
            entry = stats.setdefault(did, {"count": 0, "long_expiry": False})
            entry["count"] += 1
            if is_long:
                entry["long_expiry"] = True
    return stats


def assess_file_record(
    record: dict,
    share_stats: dict[str, dict],
    *,
    now: datetime | None = None,
    include_ml_preview: bool = False,
) -> dict:
    """Build a full assessment payload for one stored `vault_file` record."""
    cur = now or datetime.now(UTC)
    uploaded = _parse_iso(record.get("uploaded_at"), cur)
    age_days = max(0.0, (cur - uploaded).total_seconds() / 86400.0)
    did = record["data_id"]
    st = share_stats.get(did, {"count": 0, "long_expiry": False})
    active_shares = int(st["count"])
    has_long = bool(st["long_expiry"])
    mismatch = bool(record.get("mismatch_flag"))
    category = str(record.get("category") or "Other")

    rule = score_rule(
        category=category,
        active_shares=active_shares,
        age_days=age_days,
        mismatch_flag=mismatch,
        has_long_expiry_share=has_long,
    )
    features_x = feature_vector(
        category=category,
        active_shares=active_shares,
        age_days=age_days,
        mismatch_flag=mismatch,
        has_long_expiry_share=has_long,
    )

    if include_ml_preview:
        ml_score = predict_demo_ml_score(
            category=category,
            active_shares=active_shares,
            age_days=age_days,
            mismatch_flag=mismatch,
            has_long_expiry_share=has_long,
        )
        combined = combine_dual_score(rule["rule_score"], ml_score)
        risk_cat = classify_risk(combined)
        scoring_mode = "dual_demo"
        rec_text = RECOMMENDATIONS[risk_cat]
    else:
        ml_score = None
        combined = rule["rule_score"]
        risk_cat = rule["risk_category"]
        scoring_mode = "rule_only"
        rec_text = rule["recommendation"]

    return {
        "data_id": did,
        "demo_label": None,
        "category": category,
        "auto_category": record.get("auto_category") or category,
        "mismatch_flag": mismatch,
        "active_shares": active_shares,
        "has_long_expiry_share": has_long,
        "age_days": round(age_days, 1),
        "retention_days": rule["retention_days"],
        "rule_score": rule["rule_score"],
        "ml_score": ml_score,
        "risk_score": combined,
        "risk_category": risk_cat,
        "scoring_mode": scoring_mode,
        "recommendation": rec_text,
        "factors": rule["factors"],
        "features": features_x,
        "assessed_at": cur.isoformat(),
        "is_demo": False,
    }


def rescan_user_files(user_id: str, data_id: str | None = None) -> int:
    """Recompute deterministic rule scores and persist on active `vault_file` rows."""
    now = datetime.now(UTC)
    share_stats = collect_share_stats(user_id, now)
    targets = (
        [files.get_owned(data_id, user_id)]
        if data_id is not None
        else files.list_owned(user_id, status="active")
    )
    count = 0
    for rec in targets:
        if not rec or rec.get("status") != "active":
            continue
        assessed = assess_file_record(rec, share_stats, now=now, include_ml_preview=False)
        files.update(
            rec["data_id"],
            risk_score=int(round(assessed["risk_score"])),
            risk_category=assessed["risk_category"],
        )
        count += 1
    return count


_DEMO_SPECS: tuple[dict, ...] = (
    {
        "data_id": "dat_demo0000000001",
        "demo_label": "passport_scan_2025.pdf (demo)",
        "category": "Identity",
        "auto_category": "Identity",
        "mismatch_flag": False,
        "active_shares": 5,
        "age_days": 420.0,
        "has_long_expiry_share": True,
    },
    {
        "data_id": "dat_demo0000000002",
        "demo_label": "cardiology_report_march.pdf (demo)",
        "category": "Medical",
        "auto_category": "Medical",
        "mismatch_flag": False,
        "active_shares": 2,
        "age_days": 210.0,
        "has_long_expiry_share": True,
    },
    {
        "data_id": "dat_demo0000000003",
        "demo_label": "tax_return_fy26.pdf (demo)",
        "category": "Financial",
        "auto_category": "Identity",
        "mismatch_flag": True,
        "active_shares": 1,
        "age_days": 120.0,
        "has_long_expiry_share": False,
    },
    {
        "data_id": "dat_demo0000000004",
        "demo_label": "bank_statement_q3.csv (demo)",
        "category": "Financial",
        "auto_category": "Financial",
        "mismatch_flag": False,
        "active_shares": 0,
        "age_days": 45.0,
        "has_long_expiry_share": False,
    },
    {
        "data_id": "dat_demo0000000005",
        "demo_label": "gps_timeline_export.json (demo)",
        "category": "Location",
        "auto_category": "Location",
        "mismatch_flag": False,
        "active_shares": 1,
        "age_days": 110.0,
        "has_long_expiry_share": False,
    },
    {
        "data_id": "dat_demo0000000006",
        "demo_label": "family_chat_archive.txt (demo)",
        "category": "Communication",
        "auto_category": "Communication",
        "mismatch_flag": False,
        "active_shares": 0,
        "age_days": 14.0,
        "has_long_expiry_share": False,
    },
)


def build_demo_assessments(now: datetime | None = None) -> list[dict]:
    """Generate demo assessments scored through the rule engine + demo FL model."""
    cur = now or datetime.now(UTC)
    out: list[dict] = []
    for spec in _DEMO_SPECS:
        rule = score_rule(
            category=spec["category"],
            active_shares=spec["active_shares"],
            age_days=spec["age_days"],
            mismatch_flag=spec["mismatch_flag"],
            has_long_expiry_share=spec["has_long_expiry_share"],
        )
        ml_score = predict_demo_ml_score(
            category=spec["category"],
            active_shares=spec["active_shares"],
            age_days=spec["age_days"],
            mismatch_flag=spec["mismatch_flag"],
            has_long_expiry_share=spec["has_long_expiry_share"],
        )
        combined = combine_dual_score(rule["rule_score"], ml_score)
        risk_cat = classify_risk(combined)
        out.append(
            {
                "data_id": spec["data_id"],
                "demo_label": spec["demo_label"],
                "category": spec["category"],
                "auto_category": spec["auto_category"],
                "mismatch_flag": spec["mismatch_flag"],
                "active_shares": spec["active_shares"],
                "has_long_expiry_share": spec["has_long_expiry_share"],
                "age_days": spec["age_days"],
                "retention_days": rule["retention_days"],
                "rule_score": rule["rule_score"],
                "ml_score": ml_score,
                "risk_score": combined,
                "risk_category": risk_cat,
                "scoring_mode": "dual_demo",
                "recommendation": RECOMMENDATIONS[risk_cat],
                "factors": rule["factors"],
                "assessed_at": cur.isoformat(),
                "is_demo": True,
            }
        )
    out.sort(key=lambda a: a["risk_score"], reverse=True)
    return out


def summarize_assessments(
    assessments: list[dict],
    *,
    is_demo: bool,
    scoring_mode: str,
) -> dict:
    """Aggregate summary payload matching ARCHITECTURE §6.5."""
    risk_summary = {"low": 0, "medium": 0, "high": 0, "critical": 0}
    by_category: dict[str, int] = {}
    for a in assessments:
        cat = a["risk_category"]
        if cat in risk_summary:
            risk_summary[cat] += 1
        by_category[a["category"]] = by_category.get(a["category"], 0) + 1

    overall = (
        round(max(a["risk_score"] for a in assessments), 1)
        if assessments
        else 0.0
    )
    high_risk_count = risk_summary["high"] + risk_summary["critical"]

    recs: list[str] = []
    if any(a["has_long_expiry_share"] for a in assessments):
        recs.append(
            "One or more files have active shares expiring beyond 30 days — consider shortening "
            "expiry windows."
        )
    if any(a["mismatch_flag"] for a in assessments):
        recs.append(
            "Classification mismatches detected — review auto-detected categories to ensure "
            "retention defaults match sensitivity."
        )
    if risk_summary["critical"] > 0:
        recs.append(RECOMMENDATIONS["critical"])
    elif risk_summary["high"] > 0:
        recs.append(RECOMMENDATIONS["high"])
    elif assessments:
        recs.append(RECOMMENDATIONS["low"])

    return {
        "overall_score": overall,
        "risk_category": classify_risk(overall) if assessments else "low",
        "high_risk_count": high_risk_count,
        "total_files": len(assessments),
        "risk_summary": risk_summary,
        "by_category": by_category,
        "recommendations": recs,
        "scoring_mode": scoring_mode,
        "model_info": DEMO_FL_MODEL if scoring_mode == "dual_demo" else None,
        "is_demo": is_demo,
    }
