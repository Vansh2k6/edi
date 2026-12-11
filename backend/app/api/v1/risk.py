"""Privacy risk endpoints (ARCHITECTURE §6.5, Phase 6).

Provides:
- GET /api/v1/risk/summary
- GET /api/v1/risk/scores
- GET /api/v1/risk/scores/{data_id}
- POST /api/v1/risk/rescan

Supports `?demo=true` / `?include_ml_preview=true` so the Risk page can
demonstrate deterministic rule scoring alongside the simulated FL dual-mode
comparison (`0.6 * Rule + 0.4 * ML`) without modifying `fl/`.
"""
from __future__ import annotations

import secrets
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import require_user
from app.api.schemas_vault import CATEGORIES
from app.core import config
from app.core.envelope import envelope
from app.core.errors import ApiError
from app.core.ratelimit import limiter
from app.services.audit import emit_audit
from app.services.risk import (
    DEMO_FL_MODEL,
    assess_file_record,
    build_demo_assessments,
    collect_share_stats,
    rescan_user_files,
    summarize_assessments,
)
from app.store.container import DATA_ID_RE, files

router = APIRouter(prefix="/risk", tags=["risk"])


class RiskRescanIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    data_id: str | None = Field(default=None, pattern=r"^dat_[0-9a-f]{16}$")


def _rate(request: Request, user_id: str) -> None:
    limit, window = config.RATE_LIMITS["default"]
    if not limiter.allow(f"risk:{user_id}", limit, window):
        raise ApiError("RATE_LIMITED", "Too many requests — slow down")


def _public_row(row: dict) -> dict:
    """Strip internal feature vectors before the row leaves this API.

    `features` (FL v1.2 Phase D) is internal-only: the vault-node endpoint
    uses it to build live rows; the risk API must never expose it.
    """
    return {k: v for k, v in row.items() if k != "features"}


def _user_assessments(user_id: str, *, include_ml_preview: bool) -> list[dict]:
    now = datetime.now(UTC)
    share_stats = collect_share_stats(user_id, now)
    records = files.list_owned(user_id, status="active")
    rows = [
        assess_file_record(
            rec,
            share_stats,
            now=now,
            include_ml_preview=include_ml_preview,
        )
        for rec in records
    ]
    rows = [_public_row(r) for r in rows]
    rows.sort(key=lambda a: a["risk_score"], reverse=True)
    return rows


@router.get("/summary")
def risk_summary(
    request: Request,
    demo: bool = False,
    include_ml_preview: bool = False,
    user_id: str = Depends(require_user),
):
    _rate(request, user_id)
    if demo:
        assessments = build_demo_assessments()
        return envelope(
            summarize_assessments(assessments, is_demo=True, scoring_mode="dual_demo")
        )
    assessments = _user_assessments(user_id, include_ml_preview=include_ml_preview)
    mode = "dual_demo" if include_ml_preview else "rule_only"
    return envelope(summarize_assessments(assessments, is_demo=False, scoring_mode=mode))


@router.get("/scores")
def risk_scores(
    request: Request,
    category: str | None = None,
    min_score: float | None = Query(default=None, ge=0.0, le=100.0),
    max_score: float | None = Query(default=None, ge=0.0, le=100.0),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    demo: bool = False,
    include_ml_preview: bool = False,
    user_id: str = Depends(require_user),
):
    _rate(request, user_id)
    if category and category not in CATEGORIES:
        raise ApiError("VALIDATION_ERROR", f"category must be one of {CATEGORIES}")

    if demo:
        rows = build_demo_assessments()
        scoring_mode = "dual_demo"
        model_info = DEMO_FL_MODEL
    else:
        rows = _user_assessments(user_id, include_ml_preview=include_ml_preview)
        scoring_mode = "dual_demo" if include_ml_preview else "rule_only"
        model_info = DEMO_FL_MODEL if include_ml_preview else None

    if category:
        rows = [r for r in rows if r["category"] == category]
    if min_score is not None:
        rows = [r for r in rows if r["risk_score"] >= min_score]
    if max_score is not None:
        rows = [r for r in rows if r["risk_score"] <= max_score]

    start = (page - 1) * limit
    return envelope(
        {
            "assessments": rows[start : start + limit],
            "total": len(rows),
            "page": page,
            "scoring_mode": scoring_mode,
            "model_info": model_info,
            "is_demo": demo,
        }
    )


@router.get("/scores/{data_id}")
def risk_score_detail(
    data_id: str,
    request: Request,
    include_ml_preview: bool = False,
    user_id: str = Depends(require_user),
):
    _rate(request, user_id)
    rec = files.get_owned(data_id, user_id) if DATA_ID_RE.fullmatch(data_id) else None
    if not rec or rec.get("status") != "active":
        raise ApiError("NOT_FOUND", "File not found")  # I7: 404 for non-owned
    now = datetime.now(UTC)
    share_stats = collect_share_stats(user_id, now)
    detail = assess_file_record(
        rec,
        share_stats,
        now=now,
        include_ml_preview=include_ml_preview,
    )
    detail = _public_row(detail)
    detail["model_info"] = DEMO_FL_MODEL if include_ml_preview else None
    return envelope(detail)


@router.post("/rescan", status_code=202)
def rescan_risk(
    body: RiskRescanIn,
    request: Request,
    user_id: str = Depends(require_user),
):
    _rate(request, user_id)
    if body.data_id is not None:
        rec = files.get_owned(body.data_id, user_id)
        if not rec or rec.get("status") != "active":
            raise ApiError("NOT_FOUND", "File not found")
    rescanned = rescan_user_files(user_id, data_id=body.data_id)
    emit_audit(user_id, "risk.rescan", body.data_id or "vault", request=request)
    return envelope(
        {
            "job_id": f"rsk_{secrets.token_hex(8)}",
            "rescanned": rescanned,
            "scoring_mode": "rule_only",
        },
        202,
    )
