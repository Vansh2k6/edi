"""Vault endpoints (ARCHITECTURE §6.2) — ciphertext-only by construction.

Invariants enforced here:
- I1/I2: the backend only ever receives ciphertext + wrapped DEKs; there is
  no code path that could decrypt either.
- I3: blob bytes go to the BlobStore (MinIO later); the DB layer holds
  metadata, object pointer, wrapped DEK, and ciphertext checksum.
- I7: ownership from the token subject; non-owned reads return 404.
"""
from __future__ import annotations

import hashlib
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Form, Request, UploadFile

from app.api.deps import require_user
from app.api.schemas_vault import CATEGORIES, ClassifyOverrideIn
from app.core import config
from app.core.envelope import envelope
from app.core.errors import ApiError
from app.core.ratelimit import limiter
from app.services.audit import emit_audit
from app.services.risk import rescan_user_files, score_rule
from app.store.container import DATA_ID_RE, blobs, files, keys

router = APIRouter(prefix="/vault", tags=["vault"])


@router.get("/keys")
def get_keys(user_id: str = Depends(require_user)):
    """Opaque wrapped-KEK blobs for client-side unlock (ADR-002 Option A).
    The server cannot interpret these — it never sees the KEK or passphrase."""
    blob = keys.get_kek_blob(user_id)
    if not blob:
        raise ApiError("NOT_FOUND", "Vault not initialized")
    return envelope(
        {
            "wrapped_kek_b64": blob["wrapped_kek_b64"],
            "salt_b64": blob["salt_b64"],
            "kdf_params": blob["kdf_params"],
        }
    )


def _rate(request: Request, bucket: str, user_id: str) -> None:
    limit, window = config.RATE_LIMITS[bucket]
    if not limiter.allow(f"{bucket}:{user_id}", limit, window):
        raise ApiError("RATE_LIMITED", "Too many requests — slow down")


def _now() -> str:
    return datetime.now(UTC).isoformat()


@router.post("/upload", status_code=201)
async def upload(
    request: Request,
    file: UploadFile,
    user_category: str = Form("Communication"),
    auto_category: str = Form("Communication"),  # browser classifier result (ADR-007)
    confidence: float = Form(0.0),
    wrapped_dek_b64: str = Form(...),
    iv_b64: str = Form(...),
    filename_ct_b64: str = Form(...),
    filename_iv_b64: str = Form(...),
    data_id: str = Form(...),
    user_id: str = Depends(require_user),
):
    _rate(request, "upload", user_id)

    if user_category not in CATEGORIES:
        raise ApiError("VALIDATION_ERROR", f"user_category must be one of {CATEGORIES}")
    if auto_category not in CATEGORIES:
        raise ApiError("VALIDATION_ERROR", f"auto_category must be one of {CATEGORIES}")
    if not 0.0 <= confidence <= 1.0:
        raise ApiError("VALIDATION_ERROR", "confidence must be within 0..1")
    if not wrapped_dek_b64 or not iv_b64 or not filename_ct_b64 or not filename_iv_b64:
        raise ApiError("VALIDATION_ERROR", "wrapped_dek_b64, iv_b64, filename fields required")

    client_checksum = request.headers.get("X-Checksum-SHA256")
    if not client_checksum:
        raise ApiError("VALIDATION_ERROR", "X-Checksum-SHA256 header required")

    # The client mints data_id BEFORE encrypting, so ciphertext, wrapped-DEK,
    # and filename AAD all bind to it (ADR-017). The server must adopt it as
    # the canonical record key — substituting its own id would make every
    # later unwrap/decrypt fail GCM auth. Untrusted input: validate shape,
    # and treat collisions as an error rather than an overwrite.
    if not DATA_ID_RE.fullmatch(data_id):
        raise ApiError("VALIDATION_ERROR", "data_id must match dat_ + 16 lowercase hex chars")

    ciphertext = await file.read()
    if len(ciphertext) > config.MAX_UPLOAD_BYTES:
        raise ApiError("FILE_TOO_LARGE", "Upload exceeds 50 MB limit")

    # Server-side SHA-256 of RECEIVED BYTES must equal the client's
    # checksum-of-ciphertext (ADR-017) — rejects corrupted/swapped uploads.
    received_hash = hashlib.sha256(ciphertext).hexdigest()
    if received_hash != client_checksum:
        raise ApiError("VALIDATION_ERROR", "Checksum mismatch — upload rejected")

    object_key = f"{user_id}/{data_id}"

    # Blob first, metadata second (T3.2: no metadata row for failed writes).
    try:
        blobs.put(object_key, ciphertext)
        mismatch_flag = user_category != auto_category
        initial = score_rule(
            category=user_category,
            active_shares=0,
            age_days=0.0,
            mismatch_flag=mismatch_flag,
            has_long_expiry_share=False,
        )
        record = files.create(
            owner_id=user_id,
            data_id=data_id,
            object_key=object_key,
            category=user_category,
            auto_category=auto_category,
            confidence=confidence,
            mismatch_flag=mismatch_flag,
            size_bytes=len(ciphertext),
            filename_ct_b64=filename_ct_b64,
            filename_iv_b64=filename_iv_b64,
            wrapped_dek_b64=wrapped_dek_b64,
            iv_b64=iv_b64,
            checksum_sha256=received_hash,
            status="active",
            risk_score=int(round(initial["rule_score"])),
            risk_category=initial["risk_category"],
            uploaded_at=_now(),
            content_type="application/octet-stream",  # plaintext type not trusted
        )
    except ValueError as e:
        # Duplicate data_id (metadata already exists): roll back the just-
        # written blob so no orphan ciphertext survives the failed upload.
        blobs.delete(object_key)
        code = "ALREADY_EXISTS" if "duplicate data_id" in str(e) else "VALIDATION_ERROR"
        raise ApiError(code, str(e)) from e
    emit_audit(user_id, "vault.upload", data_id, request=request)
    return envelope(
        {
            "data_id": record["data_id"],
            "object_key": object_key,
            "auto_category": record["auto_category"],
            "mismatch_flag": record["mismatch_flag"],
        },
        201,
    )


@router.get("/files")
def list_files(
    category: str | None = None,
    status: str | None = None,
    sort: str = "-uploaded_at",
    page: int = 1,
    limit: int = 20,
    user_id: str = Depends(require_user),
):
    if category and category not in CATEGORIES:
        raise ApiError("VALIDATION_ERROR", "unknown category")
    all_owned = files.list_owned(user_id, category=category, status=status, sort=sort)
    start = max(0, (page - 1) * limit)
    rows = [
        {
            "data_id": f["data_id"],
            "filename_ct_b64": f["filename_ct_b64"],  # client decrypts names (ADR-006)
            "filename_iv_b64": f["filename_iv_b64"],
            "wrapped_dek_b64": f["wrapped_dek_b64"],
            "iv_b64": f["iv_b64"],
            "category": f["category"],
            "size_bytes": f["size_bytes"],
            "risk_score": f["risk_score"],
            "risk_category": f["risk_category"],
            "status": f["status"],
            "uploaded_at": f["uploaded_at"],
        }
        for f in all_owned[start : start + limit]
    ]
    return envelope({"files": rows, "total": len(all_owned), "page": page})


@router.get("/files/{data_id}")
def file_detail(data_id: str, user_id: str = Depends(require_user)):
    f = files.get_owned(data_id, user_id)
    if not f:
        raise ApiError("NOT_FOUND", "File not found")  # 404 for non-owned (I7)
    return envelope(
        {
            "data_id": f["data_id"],
            "filename_ct_b64": f["filename_ct_b64"],
            "filename_iv_b64": f["filename_iv_b64"],
            "wrapped_dek_b64": f["wrapped_dek_b64"],
            "iv_b64": f["iv_b64"],
            "category": f["category"],
            "auto_category": f["auto_category"],
            "confidence": f["confidence"],
            "mismatch_flag": f["mismatch_flag"],
            "size_bytes": f["size_bytes"],
            "risk_score": f["risk_score"],
            "risk_category": f["risk_category"],
            "status": f["status"],
            "uploaded_at": f["uploaded_at"],
            "checksum_sha256": f["checksum_sha256"],
        }
    )


@router.get("/files/{data_id}/download")
def download(data_id: str, request: Request, user_id: str = Depends(require_user)):
    _rate(request, "download", user_id)
    f = files.get_owned(data_id, user_id)
    if not f:
        raise ApiError("NOT_FOUND", "File not found")
    blob = blobs.get(f["object_key"])
    if blob is None:
        raise ApiError("NOT_FOUND", "Blob missing")
    emit_audit(user_id, "vault.download", data_id, request=request)
    return envelope(
        {
            "data_id": f["data_id"],
            "ciphertext_b64": __import__("base64").b64encode(blob).decode(),
            "wrapped_dek_b64": f["wrapped_dek_b64"],
            "iv_b64": f["iv_b64"],
            "checksum_sha256": f["checksum_sha256"],
            # Encrypted filename travels with the blob so the client can name
            # the download without a second round trip (ADR-006: names are
            # ciphertext on the wire, decrypted client-side only).
            "filename_ct_b64": f["filename_ct_b64"],
            "filename_iv_b64": f["filename_iv_b64"],
        }
    )


@router.delete("/files/{data_id}")
def delete_file(data_id: str, request: Request, user_id: str = Depends(require_user)):
    f = files.get_owned(data_id, user_id)
    if not f:
        raise ApiError("NOT_FOUND", "File not found")
    blobs.delete(f["object_key"])
    files.delete(data_id)
    emit_audit(user_id, "vault.delete", data_id, request=request)
    return envelope({"deleted": True})


@router.get("/categories")
def categories():
    return envelope(
        {
            "categories": [
                {"name": c, "sensitivity": s, "default_retention_days": r}
                for c, s, r in [
                    ("Identity", "high", 3650),
                    ("Financial", "high", 2555),
                    ("Medical", "high", 3650),
                    ("Location", "medium", 730),
                    ("Communication", "medium", 1095),
                ]
            ]
        }
    )


@router.get("/stats")
def stats(user_id: str = Depends(require_user)):
    owned = files.list_owned(user_id)
    total_size = sum(f["size_bytes"] for f in owned)
    buckets = {"low": 0, "medium": 0, "high": 0, "critical": 0}
    for f in owned:
        buckets[f["risk_category"]] = buckets.get(f["risk_category"], 0) + 1
    overall = max((f["risk_score"] for f in owned), default=0)
    return envelope(
        {
            "total_files": len(owned),
            "total_size_bytes": total_size,
            "by_category": {
                c: sum(1 for f in owned if f["category"] == c) for c in CATEGORIES
            },
            "risk_summary": buckets,
            "overall_risk": overall,
        }
    )


@router.patch("/files/{data_id}/classification")
def override_classification(
    data_id: str,
    body: ClassifyOverrideIn,
    request: Request,
    user_id: str = Depends(require_user),
):
    f = files.get_owned(data_id, user_id)
    if not f:
        raise ApiError("NOT_FOUND", "File not found")
    if body.user_category not in CATEGORIES:
        raise ApiError("VALIDATION_ERROR", f"user_category must be one of {CATEGORIES}")
    mismatch = body.user_category != f["auto_category"]
    files.update(
        data_id,
        category=body.user_category,
        mismatch_flag=mismatch,
    )
    rescan_user_files(user_id, data_id=data_id)
    emit_audit(user_id, "vault.category_override", data_id, request=request)
    return envelope({"updated_classification": body.user_category, "mismatch_flag": mismatch})
