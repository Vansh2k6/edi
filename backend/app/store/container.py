"""Wires concrete store implementations by config (the Supabase swap point).

VAULT_DB_BACKEND / VAULT_BLOB_BACKEND select the implementation family:
- memory (default)  → in-memory stores (dev/demo; state dies with process)
- supabase          → Postgres tables + Storage bucket (see store/supabase/)

Both families satisfy the Protocols in store/base.py, so no call site
upstream changes. The supabase path applies its DDL idempotently when the
bundle is constructed (i.e. at import time in supabase mode).
"""

from __future__ import annotations

import hmac
import os
import re
import threading

from app.store.audit_helpers import GENESIS_HMAC, compute_record_hmac, verify_ordered_rows
from app.store.base import AuditStore, BlobStore, KeyStore, KVStore, UserStore
from app.store.memory import MemoryBlobStore, MemoryKeyStore, MemoryKV, MemoryUserStore

DATA_ID_RE = re.compile(r"^dat_[0-9a-f]{16}$")
SHARE_ID_RE = re.compile(r"^shr_[0-9a-f]{16}$")


class FileRegistry:
    """data_id -> vault file metadata record (memory implementation).

    Ownership rule (I7): every accessor requires user_id from the token and
    returns only records whose owner matches.
    """

    def __init__(self) -> None:
        self._files: dict[str, dict] = {}
        self._lock = threading.Lock()

    def create(self, **fields) -> dict:
        """Create a record. `data_id` may be supplied by the caller (the
        client mints it before encrypting so every AAD binds to it); when
        omitted the registry mints one. Duplicate ids are rejected, never
        overwritten."""
        data_id = fields.get("data_id")
        if data_id is None:
            import secrets

            data_id = f"dat_{secrets.token_hex(8)}"
        elif not DATA_ID_RE.fullmatch(data_id):
            raise ValueError(f"malformed data_id: {data_id!r}")
        record = {"data_id": data_id, **fields}
        with self._lock:
            if data_id in self._files:
                raise ValueError(f"duplicate data_id: {data_id}")
            self._files[data_id] = record
        return record

    def get_owned(self, data_id: str, owner_id: str) -> dict | None:
        with self._lock:
            f = self._files.get(data_id)
            # 404 (not 403) for non-owned resources — invariant I7
            return f if f and f["owner_id"] == owner_id else None

    def list_owned(
        self,
        owner_id: str,
        category: str | None = None,
        status: str | None = None,
        sort: str = "-uploaded_at",
    ) -> list[dict]:
        with self._lock:
            files = [
                f
                for f in self._files.values()
                if f["owner_id"] == owner_id
                and (category is None or f["category"] == category)
                and (status is None or f["status"] == status)
            ]
        key = sort.lstrip("-")
        reverse = sort.startswith("-")
        allowed = {"uploaded_at", "size_bytes", "risk_score"}
        if key in allowed:
            files.sort(key=lambda f: f.get(key, 0), reverse=reverse)
        return files

    def update(self, data_id: str, **fields) -> dict | None:
        with self._lock:
            f = self._files.get(data_id)
            if f:
                f.update(fields)
            return f

    def delete(self, data_id: str) -> bool:
        with self._lock:
            return self._files.pop(data_id, None) is not None


class ShareRegistry:
    """share + share_item records (memory implementation).

    Security contract (Phase 4 / handbook §15):
    - Client-minted `share_id` is adopted verbatim (the AAD binds it);
      duplicates raise ValueError (mapped to 409 upstream).
    - Owner accessors scope by owner_id (I7: 404, never 403).
    - `get_active` checks revocation AND expiry in the same read and compares
      the access proof constant-time; every failure reads as None so the API
      can return one indistinguishable 404 (SEC-08).
    """

    def __init__(self) -> None:
        self._shares: dict[str, dict] = {}
        self._items: dict[str, dict[str, str]] = {}
        self._lock = threading.Lock()

    def create(self, **fields) -> dict:
        share_id = fields.get("share_id")
        if share_id is None:
            import secrets

            share_id = f"shr_{secrets.token_hex(8)}"
        elif not SHARE_ID_RE.fullmatch(share_id):
            raise ValueError(f"malformed share_id: {share_id!r}")
        items = list(fields.get("items") or [])
        if not items:
            raise ValueError("share must include at least one item")
        record = {
            "share_id": share_id,
            "owner_id": fields["owner_id"],
            "share_key_hash": fields["share_key_hash"],
            "permission_type": fields.get("permission_type", "read"),
            "recipient_label": fields.get("recipient_label"),
            "access_mode": fields.get("access_mode", "unlimited"),
            "expires_at": fields["expires_at"],
            "revoked_at": fields.get("revoked_at"),
            "consumed_at": fields.get("consumed_at"),
            "access_count": int(fields.get("access_count") or 0),
            "last_device": fields.get("last_device"),
            "last_accessed_at": fields.get("last_accessed_at"),
            "created_at": fields.get("created_at") or _now(),
        }
        with self._lock:
            if share_id in self._shares:
                raise ValueError(f"duplicate share_id: {share_id}")
            self._shares[share_id] = record
            self._items[share_id] = {it["data_id"]: it["rewrapped_dek_b64"] for it in items}
        return {
            **record,
            "data_ids": [it["data_id"] for it in items],
            "item_count": len(items),
        }

    def list_owned(self, owner_id: str) -> list[dict]:
        with self._lock:
            shares = []
            for s in self._shares.values():
                if s["owner_id"] == owner_id:
                    data_ids = list(self._items.get(s["share_id"], {}).keys())
                    shares.append({**s, "data_ids": data_ids, "item_count": len(data_ids)})
        shares.sort(key=lambda s: s["created_at"], reverse=True)
        return shares

    def get_owned(self, share_id: str, owner_id: str) -> dict | None:
        with self._lock:
            s = self._shares.get(share_id)
            # 404 (not 403) for non-owned resources — invariant I7
            if not s or s["owner_id"] != owner_id:
                return None
            items = [
                {"data_id": d, "rewrapped_dek_b64": r}
                for d, r in self._items.get(share_id, {}).items()
            ]
        return {
            **s,
            "items": items,
            "data_ids": [it["data_id"] for it in items],
            "item_count": len(items),
        }

    def revoke(self, share_id: str, owner_id: str, revoked_at: str) -> bool:
        with self._lock:
            s = self._shares.get(share_id)
            if not s or s["owner_id"] != owner_id or s["revoked_at"] is not None:
                return False
            s["revoked_at"] = revoked_at
            return True

    def get_active(self, share_id: str, proof_hex: str, now: str) -> dict | None:
        with self._lock:
            s = self._shares.get(share_id)
            if (
                not s
                or s["revoked_at"] is not None
                or s.get("consumed_at") is not None
                or not (s["expires_at"] > now)
            ):
                return None
            if not proof_hex or not hmac.compare_digest(s["share_key_hash"], proof_hex):
                return None
            items = [
                {"data_id": d, "rewrapped_dek_b64": r}
                for d, r in self._items.get(share_id, {}).items()
            ]
        return {**s, "items": items}

    def increment_access(self, share_id: str) -> None:
        with self._lock:
            s = self._shares.get(share_id)
            if s:
                s["access_count"] += 1

    def update_owned(self, share_id: str, owner_id: str, **fields) -> dict | None:
        with self._lock:
            s = self._shares.get(share_id)
            if not s or s["owner_id"] != owner_id or s["revoked_at"] is not None:
                return None
            if "access_mode" in fields:
                s["access_mode"] = fields["access_mode"]
                s["consumed_at"] = None
            if "recipient_label" in fields:
                s["recipient_label"] = fields["recipient_label"]
            if "expires_at" in fields:
                s["expires_at"] = fields["expires_at"]
            data_ids = list(self._items.get(share_id, {}).keys())
            return {**s, "data_ids": data_ids, "item_count": len(data_ids)}

    def record_access(
        self, share_id: str, device_name: str, accessed_at: str, consume: bool
    ) -> None:
        with self._lock:
            s = self._shares.get(share_id)
            if not s:
                return
            s["access_count"] += 1
            s["last_device"] = device_name
            s["last_accessed_at"] = accessed_at
            if consume:
                s["consumed_at"] = accessed_at

    def delete_owned(self, owner_id: str) -> int:
        with self._lock:
            sids = [sid for sid, s in self._shares.items() if s["owner_id"] == owner_id]
            for sid in sids:
                self._shares.pop(sid, None)
                self._items.pop(sid, None)
            return len(sids)


class MemoryAuditStore(AuditStore):
    """Hash-chained audit trail + security alerts (memory implementation)."""

    def __init__(self) -> None:
        self._subjects: dict[str, str] = {}
        self._events: list[dict] = []
        self._alerts: dict[str, dict] = {}
        self._lock = threading.Lock()

    def get_or_create_subject_ref(self, user_id: str) -> str:
        import secrets

        with self._lock:
            ref = self._subjects.get(user_id)
            if not ref:
                ref = f"sub_{secrets.token_hex(8)}"
                self._subjects[user_id] = ref
            return ref

    def get_subject_ref(self, user_id: str) -> str | None:
        with self._lock:
            return self._subjects.get(user_id)

    def delete_subject_ref(self, user_id: str) -> None:
        with self._lock:
            self._subjects.pop(user_id, None)

    def append_event(
        self,
        *,
        subject_ref: str,
        action: str,
        resource: str,
        at: str,
        ip_hash: str | None,
        payload: dict | None,
        hmac_key: bytes,
    ) -> dict:
        import json
        import secrets

        payload_str = json.dumps(payload or {}, sort_keys=True, separators=(",", ":"))
        with self._lock:
            seq = len(self._events) + 1
            prev_hmac = self._events[-1]["hmac"] if self._events else GENESIS_HMAC
            rec_hmac = compute_record_hmac(
                hmac_key=hmac_key,
                seq=seq,
                subject_ref=subject_ref,
                action=action,
                resource=resource,
                at=at,
                ip_hash=ip_hash,
                prev_hmac=prev_hmac,
                payload=payload_str,
            )
            row = {
                "seq": seq,
                "audit_id": f"aud_{secrets.token_hex(8)}",
                "subject_ref": subject_ref,
                "action": action,
                "resource": resource,
                "at": at,
                "ip_hash": ip_hash,
                "payload": payload_str,
                "prev_hmac": prev_hmac,
                "hmac": rec_hmac,
            }
            self._events.append(row)
            return dict(row)

    def list_events(
        self,
        *,
        subject_ref: str | None = None,
        action: str | None = None,
        resource: str | None = None,
        limit: int = 200,
    ) -> list[dict]:
        with self._lock:
            rows = [
                dict(r)
                for r in reversed(self._events)
                if (subject_ref is None or r["subject_ref"] == subject_ref)
                and (action is None or r["action"] == action)
                and (resource is None or resource in r["resource"])
            ]
        return rows[:limit]

    def get_event(self, audit_id: str, *, subject_ref: str | None = None) -> dict | None:
        with self._lock:
            for r in self._events:
                if r["audit_id"] == audit_id:
                    if subject_ref is not None and r["subject_ref"] != subject_ref:
                        return None
                    return dict(r)
        return None

    def verify_chain(self, hmac_key: bytes) -> dict:
        with self._lock:
            snapshot = [dict(r) for r in self._events]
        return verify_ordered_rows(snapshot, hmac_key)

    def create_alert(
        self,
        *,
        user_id: str | None,
        severity: str,
        alert_type: str,
        description: str,
        created_at: str,
    ) -> dict:
        import secrets

        aid = f"alt_{secrets.token_hex(8)}"
        row = {
            "alert_id": aid,
            "user_id": user_id,
            "severity": severity,
            "alert_type": alert_type,
            "description": description,
            "status": "open",
            "resolution_note": None,
            "created_at": created_at,
        }
        with self._lock:
            self._alerts[aid] = row
        return dict(row)

    def list_alerts(
        self,
        *,
        user_id: str | None = None,
        severity: str | None = None,
        status: str | None = None,
    ) -> list[dict]:
        with self._lock:
            rows = [
                dict(a)
                for a in self._alerts.values()
                if (user_id is None or a.get("user_id") == user_id)
                and (severity is None or a.get("severity") == severity)
                and (status is None or a.get("status") == status)
            ]
        rows.sort(key=lambda a: a["created_at"], reverse=True)
        return rows

    def update_alert(
        self,
        alert_id: str,
        *,
        user_id: str | None,
        status: str,
        resolution_note: str | None = None,
    ) -> dict | None:
        with self._lock:
            a = self._alerts.get(alert_id)
            if not a:
                return None
            if user_id is not None and a.get("user_id") != user_id:
                return None
            a["status"] = status
            if resolution_note is not None:
                a["resolution_note"] = resolution_note
            return dict(a)


def _now() -> str:
    from datetime import UTC, datetime

    return datetime.now(UTC).isoformat()


# --- backend selection (after class definitions; read at import/reload) -----
_DB_BACKEND = os.environ.get("VAULT_DB_BACKEND", "memory")

if _DB_BACKEND in ("supabase", "sqlite"):
    from app.store.supabase.container import build_blob_store, build_supabase_stores

    users: UserStore
    keys: KeyStore
    kv: KVStore
    audit: AuditStore
    if _DB_BACKEND == "sqlite":
        from app.store.disk import build_sqlite_stores

        users, keys, kv, files, shares, audit = build_sqlite_stores()  # type: ignore[assignment]
    else:
        users, keys, kv, files, shares, audit = build_supabase_stores()  # type: ignore[assignment]
    blobs: BlobStore = build_blob_store()
else:
    kv: KVStore = MemoryKV()
    users: UserStore = MemoryUserStore()
    keys: KeyStore = MemoryKeyStore()
    blobs: BlobStore = MemoryBlobStore()
    files = FileRegistry()
    shares = ShareRegistry()
    audit: AuditStore = MemoryAuditStore()
