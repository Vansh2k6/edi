"""Hash-chained audit trail & security alert helpers (Phase 5, ADR-011)."""
from __future__ import annotations

import hashlib
import hmac
from datetime import UTC, datetime

from fastapi import Request

from app.core import config
from app.store.container import audit


def _now() -> str:
    return datetime.now(UTC).isoformat()


def hash_ip(ip: str | None) -> str | None:
    if not ip:
        return None
    return hmac.new(config.AUDIT_HMAC_KEY, ip.encode("utf-8"), hashlib.sha256).hexdigest()[:24]


def request_ip(request: Request | None) -> str | None:
    if request is None or request.client is None:
        return None
    return request.client.host


def emit_audit(
    user_id: str | None,
    action: str,
    resource: str,
    *,
    request: Request | None = None,
    payload: dict | None = None,
) -> dict:
    """Append one HMAC-chained audit row; never stores plaintext PII/filenames."""
    subject_ref = (
        audit.get_or_create_subject_ref(user_id) if user_id else "sub_anonymous"
    )
    return audit.append_event(
        subject_ref=subject_ref,
        action=action,
        resource=resource,
        at=_now(),
        ip_hash=hash_ip(request_ip(request)),
        payload=payload,
        hmac_key=config.AUDIT_HMAC_KEY,
    )


def emit_alert(
    user_id: str | None,
    severity: str,
    alert_type: str,
    description: str,
) -> dict:
    """Record a security alert for the user and admin triage views."""
    return audit.create_alert(
        user_id=user_id,
        severity=severity,
        alert_type=alert_type,
        description=description,
        created_at=_now(),
    )
