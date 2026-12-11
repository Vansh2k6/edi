"""Canonical HMAC-SHA256 hash-chain computation shared by Memory & Supabase audit stores."""
from __future__ import annotations

import hashlib
import hmac
import json

GENESIS_HMAC = "0" * 64


def canonical_audit_json(
    *,
    seq: int,
    subject_ref: str,
    action: str,
    resource: str,
    at: str,
    ip_hash: str | None,
    prev_hmac: str,
    payload: str,
) -> bytes:
    body = {
        "seq": seq,
        "subject_ref": subject_ref,
        "action": action,
        "resource": resource,
        "at": at,
        "ip_hash": ip_hash or "",
        "prev": prev_hmac,
        "payload": payload,
    }
    return json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
        "utf-8"
    )


def compute_record_hmac(
    *,
    hmac_key: bytes,
    seq: int,
    subject_ref: str,
    action: str,
    resource: str,
    at: str,
    ip_hash: str | None,
    prev_hmac: str,
    payload: str,
) -> str:
    msg = canonical_audit_json(
        seq=seq,
        subject_ref=subject_ref,
        action=action,
        resource=resource,
        at=at,
        ip_hash=ip_hash,
        prev_hmac=prev_hmac,
        payload=payload,
    )
    return hmac.new(hmac_key, msg, hashlib.sha256).hexdigest()


def verify_ordered_rows(rows: list[dict], hmac_key: bytes) -> dict:
    """Walk ordered audit_trail rows 1..N, recomputing prev links and HMACs."""
    expected_prev = GENESIS_HMAC
    expected_seq = 1
    for row in rows:
        seq = int(row["seq"])
        if seq != expected_seq or row["prev_hmac"] != expected_prev:
            return {"chain_valid": False, "checked": expected_seq - 1, "broken_at": seq}
        expected_hmac = compute_record_hmac(
            hmac_key=hmac_key,
            seq=seq,
            subject_ref=row["subject_ref"],
            action=row["action"],
            resource=row["resource"],
            at=row["at"],
            ip_hash=row.get("ip_hash"),
            prev_hmac=row["prev_hmac"],
            payload=row.get("payload") or "{}",
        )
        if not hmac.compare_digest(expected_hmac, row["hmac"]):
            return {"chain_valid": False, "checked": expected_seq - 1, "broken_at": seq}
        expected_prev = row["hmac"]
        expected_seq += 1
    return {"chain_valid": True, "checked": len(rows), "broken_at": None}
