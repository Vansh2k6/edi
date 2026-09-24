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


class BlobStore(Protocol):
    """Ciphertext bytes only, addressed by opaque object keys (I3)."""

    def put(self, object_key: str, data: bytes) -> None: ...

    def get(self, object_key: str) -> bytes | None: ...

    def delete(self, object_key: str) -> bool: ...

    def exists(self, object_key: str) -> bool: ...
