"""User audit trail & security alerts endpoints (ARCHITECTURE §6.7, Phase 5)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict

from app.api.deps import require_user
from app.core import config
from app.core.envelope import envelope
from app.core.errors import ApiError
from app.core.ratelimit import limiter
from app.store.audit_helpers import compute_record_hmac
from app.store.container import audit

router = APIRouter(prefix="/audit", tags=["audit"])


class AlertAckIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str = "acknowledged"


def _rate(user_id: str) -> None:
    limit, window = config.RATE_LIMITS["default"]
    if not limiter.allow(f"audit:{user_id}", limit, window):
        raise ApiError("RATE_LIMITED", "Too many requests — slow down")


def _row_valid(row: dict) -> bool:
    expected = compute_record_hmac(
        hmac_key=config.AUDIT_HMAC_KEY,
        seq=int(row["seq"]),
        subject_ref=row["subject_ref"],
        action=row["action"],
        resource=row["resource"],
        at=row["at"],
        ip_hash=row.get("ip_hash"),
        prev_hmac=row["prev_hmac"],
        payload=row.get("payload") or "{}",
    )
    return expected == row["hmac"]


@router.get("/trail")
def user_audit_trail(
    request: Request,
    action: str | None = None,
    resource: str | None = None,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=200),
    user_id: str = Depends(require_user),
):
    _rate(user_id)
    subject_ref = audit.get_subject_ref(user_id)
    if not subject_ref:
        return envelope({"entries": [], "total": 0, "page": page, "chain_valid": True})
    rows = audit.list_events(subject_ref=subject_ref, action=action, resource=resource, limit=500)
    start = (page - 1) * limit
    entries = [{**r, "hash_chain_valid": _row_valid(r)} for r in rows[start : start + limit]]
    integrity = audit.verify_chain(config.AUDIT_HMAC_KEY)
    return envelope(
        {
            "entries": entries,
            "total": len(rows),
            "page": page,
            "chain_valid": integrity["chain_valid"],
        }
    )


@router.get("/trail/{audit_id}")
def user_audit_detail(audit_id: str, user_id: str = Depends(require_user)):
    _rate(user_id)
    subject_ref = audit.get_subject_ref(user_id)
    if not subject_ref:
        raise ApiError("NOT_FOUND", "Audit entry not found")
    row = audit.get_event(audit_id, subject_ref=subject_ref)
    if not row:
        raise ApiError("NOT_FOUND", "Audit entry not found")
    return envelope({**row, "hash_chain_valid": _row_valid(row)})


@router.get("/alerts")
def user_alerts(
    severity: str | None = None,
    status: str | None = None,
    user_id: str = Depends(require_user),
):
    _rate(user_id)
    rows = audit.list_alerts(user_id=user_id, severity=severity, status=status)
    return envelope({"alerts": rows, "total": len(rows)})


@router.patch("/alerts/{alert_id}")
def acknowledge_alert(
    alert_id: str,
    body: AlertAckIn,
    user_id: str = Depends(require_user),
):
    _rate(user_id)
    if body.status not in {"acknowledged", "open"}:
        raise ApiError("VALIDATION_ERROR", "status must be acknowledged or open")
    updated = audit.update_alert(alert_id, user_id=user_id, status=body.status)
    if not updated:
        raise ApiError("NOT_FOUND", "Alert not found")
    return envelope(updated)
