"""Supabase Storage blob store (ciphertext only, I3) + wiring factory.

Flipping logic (zero call-site changes — the store/base.py promise):
- VAULT_BLOB_BACKEND=memory (default)  → MemoryBlobStore
- VAULT_BLOB_BACKEND=supabase          → SupabaseBlobStore (Storage REST)
- VAULT_DB_BACKEND=memory (default)    → memory stores
- VAULT_DB_BACKEND=supabase            → Postgres stores over DATABASE_URL

Supabase config (server-side only — never shipped to the browser, I1/I2):
- SUPABASE_URL               e.g. https://<ref>.supabase.co
- SUPABASE_SERVICE_ROLE_KEY  service-role key (bypasses RLS; backend-only)
- SUPABASE_STORAGE_BUCKET    default `vault-blobs` (must be a PRIVATE bucket)
"""

from __future__ import annotations

import os

import httpx

from app.store.base import BlobStore
from app.store.supabase.db import AsyncBridge, build_engine
from app.store.supabase.schema import apply_schema
from app.store.supabase.stores import (
    SupabaseAuditStore,
    SupabaseFileRegistry,
    SupabaseKeyStore,
    SupabaseKVStore,
    SupabaseShareStore,
    SupabaseUserStore,
)


class SupabaseBlobStore(BlobStore):
    """Ciphertext bytes in a private Supabase Storage bucket via service role.

    Object keys are opaque (`{owner_id}/{data_id}`) exactly like the memory
    store; no plaintext ever passes through here (I3).
    """

    def __init__(
        self, url: str, service_key: str, bucket: str, client_factory=httpx.Client
    ) -> None:
        self._base = f"{url.rstrip('/')}/storage/v1"
        self._key = service_key
        self._bucket = bucket
        # Injectable for tests (MockTransport); production uses httpx.Client.
        self._client_factory = client_factory

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        h = {"Authorization": f"Bearer {self._key}", "apikey": self._key}
        if extra:
            h.update(extra)
        return h

    def _request(
        self,
        method: str,
        path: str,
        *,
        data: bytes | None = None,
        extra_headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        with self._client_factory(timeout=60.0) as client:
            return client.request(
                method,
                f"{self._base}{path}",
                headers=self._headers(extra_headers),
                content=data,
            )

    def put(self, object_key: str, data: bytes) -> None:
        resp = self._request(
            "POST",
            f"/object/{self._bucket}/{object_key}",
            data=data,
            extra_headers={"content-type": "application/octet-stream", "x-upsert": "true"},
        )
        # x-upsert should make POST create-or-update; treat 409 as retry-via-PUT.
        if resp.status_code == 409:
            resp = self._request(
                "PUT",
                f"/object/{self._bucket}/{object_key}",
                data=data,
                extra_headers={"content-type": "application/octet-stream"},
            )
        resp.raise_for_status()

    def get(self, object_key: str) -> bytes | None:
        resp = self._request("GET", f"/object/{self._bucket}/{object_key}")
        if resp.status_code == 404:
            return None
        resp.raise_for_status()
        return resp.content

    def delete(self, object_key: str) -> bool:
        # Single-object delete: DELETE /object/{bucket}/{key} (no body needed;
        # httpx delete helpers reject bodies).
        resp = self._request("DELETE", f"/object/{self._bucket}/{object_key}")
        # Storage returns 400 (not 404) for a missing key — both mean "nothing
        # to delete" for this boolean operation. Auth/server errors still raise.
        if resp.status_code in (400, 404):
            return False
        resp.raise_for_status()
        return True

    def exists(self, object_key: str) -> bool:
        resp = self._request("HEAD", f"/object/{self._bucket}/{object_key}")
        return resp.status_code == 200


class SupabaseBundle:
    """Wired Postgres stores + the shared AsyncBridge; applies DDL once."""

    def __init__(self, database_url: str) -> None:
        self.bridge = AsyncBridge()
        self.engine = build_engine(database_url)
        self.bridge.run(apply_schema(self.engine), timeout=120.0)

        async def run(sql: str, params: dict):
            from sqlalchemy import text

            async with self.engine.begin() as conn:
                result = await conn.execute(text(sql), params)
                return result.fetchall() if result.returns_rows else None

        self._run = run
        self.users = SupabaseUserStore(self.bridge, run)
        self.keys = SupabaseKeyStore(self.bridge, run)
        self.kv = SupabaseKVStore(self.bridge, run)
        self.files = SupabaseFileRegistry(self.bridge, run)
        self.shares = SupabaseShareStore(self.bridge, run)
        self.audit = SupabaseAuditStore(self.bridge, run)

    def run_sql(self, sql: str, params: dict | None = None):
        """Diagnostic/test helper: execute raw SQL on the bundle engine."""
        return self.bridge.run(self._run(sql, params or {}))


def build_supabase_stores():
    """Return (users, keys, kv, files, shares, audit) wired against Postgres."""
    url = os.environ.get("DATABASE_URL", "")
    if not url.startswith(("postgres", "postgresql")):
        raise RuntimeError(
            "VAULT_DB_BACKEND=supabase requires a postgres DATABASE_URL, e.g. "
            "postgresql+asyncpg://postgres:<pw>@db.<ref>.supabase.co:5432/postgres"
        )
    bundle = SupabaseBundle(url)
    return bundle.users, bundle.keys, bundle.kv, bundle.files, bundle.shares, bundle.audit


def build_blob_store() -> BlobStore:
    """Blob backend per VAULT_BLOB_BACKEND (supabase requires credentials)."""
    if os.environ.get("VAULT_BLOB_BACKEND") == "filesystem":
        from app.store.disk import FilesystemBlobStore

        return FilesystemBlobStore()
    if os.environ.get("VAULT_BLOB_BACKEND", "memory") != "supabase":
        from app.store.memory import MemoryBlobStore

        return MemoryBlobStore()
    url = os.environ.get("SUPABASE_URL", "")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key:
        raise RuntimeError(
            "VAULT_BLOB_BACKEND=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY"
        )
    return SupabaseBlobStore(url, key, os.environ.get("SUPABASE_STORAGE_BUCKET", "vault-blobs"))
