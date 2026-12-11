"""Store protocols — the seam for the Supabase migration.

Everything the API layer touches is `db` / `blobs` / `kv`, typed by these
Protocols. Migrating to Supabase means implementing them over Postgres +
Storage and flipping the backend config flags; zero call-site changes
elsewhere in the codebase.
"""

from __future__ import annotations

from typing import Protocol


class KVStore(Protocol):
    """String KV for OTPs, MFA sessions, token blacklist, counters.

    Volatile entries (OTPs, lockouts, sessions, blacklist) pass `ttl_s` on
    set/incr; backends map it to their native expiry (Redis SETEX / Postgres
    expires_at column at the swap). Entries written without ttl_s never
    expire."""

    def get(self, key: str) -> str | None: ...

    def set(self, key: str, value: str, ttl_s: int | None = None) -> None: ...

    def pop(self, key: str) -> str | None: ...

    def incr(self, key: str, ttl_s: int | None = None) -> int: ...


class UserStore(Protocol):
    """User accounts. Emails are case-insensitive keys."""

    def create_user(self, **fields) -> dict: ...

    def get_user(self, user_id: str) -> dict | None: ...

    def get_user_by_email(self, email: str) -> dict | None: ...

    def update_user(self, user_id: str, **fields) -> dict | None: ...

    def consume_backup_code(self, user_id: str, code_hash: str) -> bool: ...

    def list_users(self) -> list[dict]: ...

    def delete_user(self, user_id: str) -> bool: ...


class KeyStore(Protocol):
    """Opaque wrapped-key blobs ONLY. No method here can ever see or
    produce a plaintext KEK/DEK (ADR-002 Option A, invariant I1/I2)."""

    def set_kek_blob(
        self, user_id: str, wrapped_kek_b64: str, kdf_params: dict, salt_b64: str = ""
    ) -> None: ...

    def get_kek_blob(self, user_id: str) -> dict | None: ...

    def set_recovery_blob(self, user_id: str, wrapped_kek_b64: str, iv_b64: str) -> None: ...

    def get_recovery_blob(self, user_id: str) -> dict | None: ...

    def set_recovery_confirmed(self, user_id: str, confirmed_at: str) -> None: ...

    def get_recovery_confirmed_at(self, user_id: str) -> str | None: ...

    def delete_user_keys(self, user_id: str) -> None: ...


class BlobStore(Protocol):
    """Ciphertext bytes only, addressed by opaque object keys (I3)."""

    def put(self, object_key: str, data: bytes) -> None: ...

    def get(self, object_key: str) -> bytes | None: ...

    def delete(self, object_key: str) -> bool: ...

    def exists(self, object_key: str) -> bool: ...


class ShareStore(Protocol):
    """Link shares (Phase 4): owner-scoped management + proof-checked access.

    Security contract:
    - `create(**fields)` adopts the client-minted `share_id` (the AAD binds
      it, so the server must never re-key it); duplicates raise ValueError.
    - Owner accessors require the token owner and return None when the share
      belongs to someone else (404, never 403 — I7).
    - `get_active` is the public accessor: it evaluates expiry AND revocation
      in the same read (`revoked_at IS NULL AND expires_at > now`) and checks
      the access proof constant-time. Invalid, expired, revoked and
      proof-mismatched shares all read as None so the API can return one
      indistinguishable 404 (SEC-08).
    - `increment_access` fires only after a successful public download.
    """

    def create(self, **fields) -> dict: ...

    def list_owned(self, owner_id: str) -> list[dict]: ...

    def get_owned(self, share_id: str, owner_id: str) -> dict | None: ...

    def revoke(self, share_id: str, owner_id: str, revoked_at: str) -> bool: ...

    def get_active(self, share_id: str, proof_hex: str, now: str) -> dict | None: ...

    def increment_access(self, share_id: str) -> None: ...

    def update_owned(self, share_id: str, owner_id: str, **fields) -> dict | None: ...

    def record_access(
        self, share_id: str, device_name: str, accessed_at: str, consume: bool
    ) -> None: ...

    def delete_owned(self, owner_id: str) -> int: ...


class AuditStore(Protocol):
    """Tamper-evident HMAC-SHA256 hash-chained audit trail & security alerts."""

    def get_or_create_subject_ref(self, user_id: str) -> str: ...

    def get_subject_ref(self, user_id: str) -> str | None: ...

    def delete_subject_ref(self, user_id: str) -> None: ...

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
    ) -> dict: ...

    def list_events(
        self,
        *,
        subject_ref: str | None = None,
        action: str | None = None,
        resource: str | None = None,
        limit: int = 200,
    ) -> list[dict]: ...

    def get_event(self, audit_id: str, *, subject_ref: str | None = None) -> dict | None: ...

    def verify_chain(self, hmac_key: bytes) -> dict: ...

    def create_alert(
        self,
        *,
        user_id: str | None,
        severity: str,
        alert_type: str,
        description: str,
        created_at: str,
    ) -> dict: ...

    def list_alerts(
        self,
        *,
        user_id: str | None = None,
        severity: str | None = None,
        status: str | None = None,
    ) -> list[dict]: ...

    def update_alert(
        self,
        alert_id: str,
        *,
        user_id: str | None,
        status: str,
        resolution_note: str | None = None,
    ) -> dict | None: ...
