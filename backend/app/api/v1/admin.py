"""Admin endpoints (ARCHITECTURE §6.8, metadata-only, require_admin)."""
from __future__ import annotations

import csv
import io
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict

from app.api.deps import require_admin
from app.core import config
from app.core.envelope import envelope
from app.core.errors import ApiError
from app.core.ratelimit import limiter
from app.services.audit import emit_audit
from app.store.audit_helpers import compute_record_hmac
from app.store.container import audit, files, shares, users

router = APIRouter(prefix="/admin", tags=["admin"])


class AdminUserPatchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    identity_status: str | None = None
    role: str | None = None


class AdminAlertPatchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str
    resolution_note: str | None = None


def _rate(admin_id: str) -> None:
    limit, window = config.RATE_LIMITS["default"]
    if not limiter.allow(f"admin:{admin_id}", limit, window):
        raise ApiError("RATE_LIMITED", "Too many requests — slow down")


@router.get("/stats")
def admin_stats(admin_id: str = Depends(require_admin)):
    _rate(admin_id)
    all_users = users.list_users()
    now_iso = datetime.now(UTC).isoformat()
    total_files = 0
    total_bytes = 0
    active_shares = 0
    for u in all_users:
        u_files = files.list_owned(u["user_id"])
        total_files += len(u_files)
        total_bytes += sum(int(f.get("size_bytes") or 0) for f in u_files)
        for s in shares.list_owned(u["user_id"]):
            if s.get("revoked_at") is None and (s.get("expires_at") or "") > now_iso:
                active_shares += 1
    alerts = audit.list_alerts()
    open_alerts = sum(1 for a in alerts if a.get("status") == "open")
    integrity = audit.verify_chain(config.AUDIT_HMAC_KEY)
    return envelope(
        {
            "total_users": len(all_users),
            "total_files": total_files,
            "total_size_bytes": total_bytes,
            "active_shares": active_shares,
            "open_alerts": open_alerts,
            "audit_chain_valid": integrity["chain_valid"],
            "audit_records": integrity["checked"],
        }
    )


@router.get("/users")
def admin_list_users(
    search: str | None = None,
    status: str | None = None,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=200),
    admin_id: str = Depends(require_admin),
):
    _rate(admin_id)
    rows = []
    q = (search or "").strip().lower()
    for u in users.list_users():
        if status and u.get("identity_status") != status:
            continue
        if q and q not in (u.get("email") or "").lower() and q not in (u.get("name") or "").lower():
            continue
        u_files = files.list_owned(u["user_id"])
        rows.append(
            {
                "user_id": u["user_id"],
                "email": u["email"],
                "name": u.get("name"),
                "role": u.get("role", "user"),
                "identity_status": u.get("identity_status") or "pending",
                "mfa_status": u.get("mfa_status") or "none",
                "file_count": len(u_files),
                "created_at": u.get("created_at"),
            }
        )
    start = (page - 1) * limit
    return envelope({"users": rows[start : start + limit], "total": len(rows), "page": page})


@router.patch("/users/{target_user_id}")
def admin_update_user(
    target_user_id: str,
    body: AdminUserPatchIn,
    request: Request,
    admin_id: str = Depends(require_admin),
):
    _rate(admin_id)
    target = users.get_user(target_user_id)
    if not target:
        raise ApiError("NOT_FOUND", "User not found")
    updates: dict = {}
    if body.identity_status is not None:
        if body.identity_status not in {"pending", "verified", "suspended"}:
            raise ApiError("VALIDATION_ERROR", "identity_status must be pending/verified/suspended")
        updates["identity_status"] = body.identity_status
    if body.role is not None:
        if body.role not in {"user", "admin"}:
            raise ApiError("VALIDATION_ERROR", "role must be user or admin")
        updates["role"] = body.role
    if updates:
        users.update_user(target_user_id, **updates)
        emit_audit(
            admin_id,
            "admin.user_update",
            target_user_id,
            request=request,
            payload=updates,
        )
    fresh = users.get_user(target_user_id)
    return envelope(
        {
            "user_id": target_user_id,
            "identity_status": fresh.get("identity_status") if fresh else None,
            "role": fresh.get("role") if fresh else None,
        }
    )


@router.get("/audit/trail")
def admin_audit_trail(
    subject_ref: str | None = None,
    action: str | None = None,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=200),
    admin_id: str = Depends(require_admin),
):
    _rate(admin_id)
    rows = audit.list_events(subject_ref=subject_ref, action=action, limit=500)
    start = (page - 1) * limit
    entries = []
    for r in rows[start : start + limit]:
        expected = compute_record_hmac(
            hmac_key=config.AUDIT_HMAC_KEY,
            seq=int(r["seq"]),
            subject_ref=r["subject_ref"],
            action=r["action"],
            resource=r["resource"],
            at=r["at"],
            ip_hash=r.get("ip_hash"),
            prev_hmac=r["prev_hmac"],
            payload=r.get("payload") or "{}",
        )
        entries.append({**r, "hash_chain_valid": expected == r["hmac"]})
    return envelope({"entries": entries, "total": len(rows), "page": page})


@router.get("/audit/integrity")
def admin_audit_integrity(admin_id: str = Depends(require_admin)):
    _rate(admin_id)
    res = audit.verify_chain(config.AUDIT_HMAC_KEY)
    return envelope({**res, "last_verified": datetime.now(UTC).isoformat()})


@router.get("/audit/export")
def admin_audit_export(admin_id: str = Depends(require_admin)):
    _rate(admin_id)
    rows = audit.list_events(limit=1000)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["seq", "audit_id", "subject_ref", "action", "resource", "at", "ip_hash", "hmac"]
    )
    for r in reversed(rows):
        writer.writerow(
            [
                r["seq"],
                r["audit_id"],
                r["subject_ref"],
                r["action"],
                r["resource"],
                r["at"],
                r.get("ip_hash") or "",
                r["hmac"],
            ]
        )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="audit-trail.csv"'},
    )


@router.get("/alerts")
def admin_list_alerts(
    severity: str | None = None,
    status: str | None = None,
    admin_id: str = Depends(require_admin),
):
    _rate(admin_id)
    rows = audit.list_alerts(severity=severity, status=status)
    return envelope({"alerts": rows, "total": len(rows)})


@router.patch("/alerts/{alert_id}")
def admin_update_alert(
    alert_id: str,
    body: AdminAlertPatchIn,
    request: Request,
    admin_id: str = Depends(require_admin),
):
    _rate(admin_id)
    if body.status not in {"open", "acknowledged", "resolved"}:
        raise ApiError("VALIDATION_ERROR", "status must be open, acknowledged, or resolved")
    updated = audit.update_alert(
        alert_id, user_id=None, status=body.status, resolution_note=body.resolution_note
    )
    if not updated:
        raise ApiError("NOT_FOUND", "Alert not found")
    emit_audit(
        admin_id,
        "admin.alert_resolve",
        alert_id,
        request=request,
        payload={"status": body.status},
    )
    return envelope(updated)
