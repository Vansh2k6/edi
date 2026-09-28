"""Wires concrete store implementations by config (the Supabase swap point).

VAULT_DB_BACKEND / VAULT_BLOB_BACKEND select the implementation family:
- memory (default)  → in-memory stores (dev/demo; state dies with process)
- supabase          → Postgres tables + Storage bucket (see store/supabase/)

Both families satisfy the Protocols in store/base.py, so no call site
upstream changes. The supabase path applies its DDL idempotently when the
bundle is constructed (i.e. at import time in supabase mode).
"""
from __future__ import annotations

import os
import re
import threading

from app.store.base import BlobStore, KeyStore, KVStore, UserStore
from app.store.memory import MemoryBlobStore, MemoryKeyStore, MemoryKV, MemoryUserStore

DATA_ID_RE = re.compile(r"^dat_[0-9a-f]{16}$")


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


# --- backend selection (after class definitions; read at import/reload) -----
_DB_BACKEND = os.environ.get("VAULT_DB_BACKEND", "memory")

if _DB_BACKEND == "supabase":
    from app.store.supabase.container import build_blob_store, build_supabase_stores

    users: UserStore
    keys: KeyStore
    kv: KVStore
    users, keys, kv, files = build_supabase_stores()  # type: ignore[assignment]
    blobs: BlobStore = build_blob_store()
else:
    kv: KVStore = MemoryKV()
    users: UserStore = MemoryUserStore()
    keys: KeyStore = MemoryKeyStore()
    blobs: BlobStore = MemoryBlobStore()
    files = FileRegistry()
