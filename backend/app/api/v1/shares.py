"""Link-sharing endpoints (handbook §15.5) — owner management + public access.

Invariants enforced here:
- I1/I2: the Share Key never reaches the backend. Clients send only its
  SHA-256 hash and DEKs re-wrapped under it; nothing in this module can
  decrypt content or recover the key.
- I7: ownership comes from the token subject. Non-owned share ids return 404.
- SEC-08: invalid, expired, revoked and proof-mismatched links all return one
  indistinguishable 404 body — never a distinct status, message or timing
  short-circuit that would reveal which share ids ever existed.

Expiry and revocation are evaluated inside the store read (`get_active`),
not by a cron job (handbook §15.7).
"""
from __future__ import annotations

import base64
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Request

from app.api.deps import require_user
from app.api.schemas_shares import ShareCreateIn
from app.core import config
from app.core.envelope import envelope
from app.core.errors import ApiError
from app.core.ratelimit import limiter
from app.services.audit import emit_audit
from app.services.risk import rescan_user_files
from app.store.container import SHARE_ID_RE, blobs, files
from app.store.container import shares as share_store

router = APIRouter(prefix="/shares", tags=["shares"])

# The single public failure body. Do not add reasons or variants: shape,
# existence, expiry, revocation and proof mismatch must be indistinguishable.
_LINK_UNAVAILABLE = "Link unavailable"


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _rate(request: Request, bucket: str, subject: str) -> None:
    limit, window = config.RATE_LIMITS[bucket]
    if not limiter.allow(f"{bucket}:{subject}", limit, window):
        raise ApiError("RATE_LIMITED", "Too many requests — slow down")


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _link_not_found() -> ApiError:
    return ApiError("NOT_FOUND", _LINK_UNAVAILABLE)


def _status_of(share: dict, now: str) -> str:
    if share.get("revoked_at"):
        return "revoked"
    return "active" if share["expires_at"] > now else "expired"


def _owner_view(share: dict, now: str) -> dict:
    return {
        "share_id": share["share_id"],
        "permission_type": share["permission_type"],
        "expires_at": share["expires_at"],
        "revoked_at": share.get("revoked_at"),
        "access_count": share["access_count"],
        "item_count": share["item_count"],
        "created_at": share["created_at"],
        "status": _status_of(share, now),
    }


def _owned_share(share_id: str, user_id: str) -> dict:
    share = share_store.get_owned(share_id, user_id) if SHARE_ID_RE.fullmatch(share_id) else None
    if not share:
        raise ApiError("NOT_FOUND", "Share not found")  # 404 for non-owned (I7)
    return share


def _active_share(share_id: str, request: Request) -> dict:
    """Public lookup: one read covers expiry, revocation and access proof."""
    proof = request.headers.get("X-Share-Proof", "")
    share = (
        share_store.get_active(share_id, proof, _now())
        if SHARE_ID_RE.fullmatch(share_id)
        else None
    )
    if not share:
        raise _link_not_found()
    return share


@router.post("", status_code=201)
def create_share(
    body: ShareCreateIn,
    request: Request,
    user_id: str = Depends(require_user),
):
    """Create a share. The client minted `share_id` and re-wrapped the DEKs.

    Every data_id must be owned by the caller and active; failing that with
    404 keeps the response indistinguishable from a data_id that never
    existed (I7).
    """
    _rate(request, "share_create", user_id)

    for item in body.items:
        record = files.get_owned(item.data_id, user_id)
        if not record or record.get("status") != "active":
            raise ApiError("NOT_FOUND", "File not found")

    now = _now()
    expires_at = (datetime.now(UTC) + timedelta(hours=body.expires_in_hours)).isoformat()
    try:
        share = share_store.create(
            share_id=body.share_id,
            owner_id=user_id,
            share_key_hash=body.share_key_hash,
            permission_type=body.permission_type,
            expires_at=expires_at,
            items=[
                {"data_id": it.data_id, "rewrapped_dek_b64": it.rewrapped_dek_b64}
                for it in body.items
            ],
            created_at=now,
        )
    except ValueError as exc:
        # Duplicate client-minted id → 409 (same contract as dat_); anything
        # else the store rejects is a validation problem.
        code = "ALREADY_EXISTS" if "duplicate share_id" in str(exc) else "VALIDATION_ERROR"
        raise ApiError(code, str(exc)) from exc

    for it in body.items:
        rescan_user_files(user_id, data_id=it.data_id)
    emit_audit(user_id, "share.create", share["share_id"], request=request)
    return envelope(_owner_view(share, now), 201)


@router.get("")
def list_shares(request: Request, user_id: str = Depends(require_user)):
    _rate(request, "default", user_id)
    now = _now()
    rows = [_owner_view(s, now) for s in share_store.list_owned(user_id)]
    return envelope({"shares": rows, "total": len(rows)})


@router.get("/{share_id}")
def share_detail(share_id: str, request: Request, user_id: str = Depends(require_user)):
    _rate(request, "default", user_id)
    share = _owned_share(share_id, user_id)
    return envelope({**_owner_view(share, _now()), "items": share["items"]})


@router.delete("/{share_id}")
def revoke_share(share_id: str, request: Request, user_id: str = Depends(require_user)):
    """Revoke immediately (the next public read fails). Idempotent for the
    owner: revoking an already-revoked share returns the original timestamp.
    Plaintext already downloaded by a recipient cannot be recalled (§15.7)."""
    _rate(request, "default", user_id)
    share = _owned_share(share_id, user_id)

    revoked_at = share.get("revoked_at")
    if revoked_at is None:
        revoked_at = _now()
        share_store.revoke(share_id, user_id, revoked_at)
        for it in share.get("items", []):
            rescan_user_files(user_id, data_id=it["data_id"])
        emit_audit(user_id, "share.revoke", share_id, request=request)
    return envelope({"share_id": share_id, "revoked": True, "revoked_at": revoked_at})


@router.get("/{share_id}/access")
def public_access(share_id: str, request: Request):
    """Recipient metadata: encrypted filenames + re-wrapped DEKs, no content.

    Names stay ciphertext: the recipient decrypts them with the DEK it
    unwraps using the fragment key, which the server never sees (§15.4).
    """
    _rate(request, "share_access", _client_ip(request))
    share = _active_share(share_id, request)

    items = []
    for item in share["items"]:
        record = files.get_owned(item["data_id"], share["owner_id"])
        if not record:
            # The owner deleted a file under an otherwise valid share: the
            # link is broken, so treat it like every other dead link.
            raise _link_not_found()
        items.append(
            {
                "data_id": record["data_id"],
                "filename_ct_b64": record["filename_ct_b64"],
                "filename_iv_b64": record["filename_iv_b64"],
                "rewrapped_dek_b64": item["rewrapped_dek_b64"],
                "iv_b64": record["iv_b64"],
                "size_bytes": record["size_bytes"],
            }
        )
    return envelope(
        {
            "share_id": share["share_id"],
            "permission_type": share["permission_type"],
            "expires_at": share["expires_at"],
            "items": items,
        }
    )


@router.get("/{share_id}/download/{data_id}")
def public_download(share_id: str, data_id: str, request: Request):
    """One file's ciphertext + re-wrapped DEK. Increments the access count."""
    _rate(request, "share_access", _client_ip(request))
    share = _active_share(share_id, request)

    rewrapped_dek = next(
        (it["rewrapped_dek_b64"] for it in share["items"] if it["data_id"] == data_id),
        None,
    )
    if rewrapped_dek is None:
        raise _link_not_found()

    record = files.get_owned(data_id, share["owner_id"])
    if not record:
        raise _link_not_found()
    blob = blobs.get(record["object_key"])
    if blob is None:
        raise _link_not_found()

    share_store.increment_access(share_id)
    emit_audit(share["owner_id"], "share.access", share_id, request=request)
    return envelope(
        {
            "data_id": record["data_id"],
            "ciphertext_b64": base64.b64encode(blob).decode(),
            "rewrapped_dek_b64": rewrapped_dek,
            "iv_b64": record["iv_b64"],
            "checksum_sha256": record["checksum_sha256"],
            "filename_ct_b64": record["filename_ct_b64"],
            "filename_iv_b64": record["filename_iv_b64"],
            "expires_at": share["expires_at"],
        }
    )
