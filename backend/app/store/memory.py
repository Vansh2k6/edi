"""In-memory implementations of the store protocols.

THE SEAM: everything the rest of the codebase touches is `db`, `blobs`,
`kv` typed by the Protocols in store/base.py. Migrating to Supabase means
writing a Postgres/Storage implementation of these protocols and flipping
VAULT_DB_BACKEND / VAULT_BLOB_BACKEND — no call-site changes.
"""

from __future__ import annotations

import hmac
import threading
import time
from collections.abc import Callable

from app.store.base import BlobStore, KeyStore, KVStore, UserStore


class MemoryKV(KVStore):
    """String KV with optional per-entry TTLs (lazy expiry on read).

    TTL semantics mirror Redis for the Supabase/Redis swap: SETEX-style
    writes via `ttl_s`, counters keep their window on repeat hits, and an
    overwrite without `ttl_s` clears the expiry. Without a TTL the entry
    is immortal — exactly the old behavior for non-volatile keys.
    """

    def __init__(self, now_fn: Callable[[], float] | None = None) -> None:
        self._d: dict[str, str] = {}
        self._exp: dict[str, float] = {}
        self._lock = threading.Lock()
        self._now_fn: Callable[[], float] = now_fn or time.time

    def _now(self) -> float:
        return self._now_fn()

    def _expire(self, key: str) -> None:
        exp = self._exp.get(key)
        if exp is not None and exp <= self._now():
            self._d.pop(key, None)
            self._exp.pop(key, None)

    def get(self, key: str) -> str | None:
        with self._lock:
            self._expire(key)
            return self._d.get(key)

    def set(self, key: str, value: str, ttl_s: int | None = None) -> None:
        with self._lock:
            self._d[key] = value
            if ttl_s is None:
                self._exp.pop(key, None)
            else:
                self._exp[key] = self._now() + ttl_s

    def pop(self, key: str) -> str | None:
        with self._lock:
            self._expire(key)
            self._exp.pop(key, None)
            return self._d.pop(key, None)

    def incr(self, key: str, ttl_s: int | None = None) -> int:
        with self._lock:
            self._expire(key)
            val = int(self._d.get(key, "0")) + 1
            self._d[key] = str(val)
            # First hit opens the window; later hits keep it (a counter's
            # TTL measures from the FIRST event, matching the lockout model).
            if ttl_s is not None and key not in self._exp:
                self._exp[key] = self._now() + ttl_s
            return val


class MemoryUserStore(UserStore):
    """Copy-on-read semantics: getters return copies, updates replace. This
    mirrors how a real DB returns detached rows and avoids shared-mutation
    bugs that a Postgres migration would silently expose."""

    def __init__(self) -> None:
        self.users: dict[str, dict] = {}  # user_id -> record
        self._by_email: dict[str, str] = {}  # lower(email) -> user_id
        self._lock = threading.Lock()

    def create_user(self, **fields) -> dict:
        import secrets

        uid = f"usr_{secrets.token_hex(8)}"
        user = {"user_id": uid, **fields}
        with self._lock:
            self.users[uid] = dict(user)
            self._by_email[user["email"].lower()] = uid
        return dict(user)

    def get_user(self, user_id: str) -> dict | None:
        with self._lock:
            u = self.users.get(user_id)
            return dict(u) if u else None

    def get_user_by_email(self, email: str) -> dict | None:
        with self._lock:
            uid = self._by_email.get(email.lower())
            u = self.users.get(uid) if uid else None
            return dict(u) if u else None

    def consume_backup_code(self, user_id: str, code_hash: str) -> bool:
        with self._lock:
            user = self.users.get(user_id)
            if not user:
                return False
            codes = list(user.get("backup_code_hashes") or [])
            match = next((c for c in codes if hmac.compare_digest(c, code_hash)), None)
            if match is None:
                return False
            codes.remove(match)
            self.users[user_id] = {**user, "backup_code_hashes": codes}
            return True

    def update_user(self, user_id: str, **fields) -> dict | None:
        with self._lock:
            u = self.users.get(user_id)
            if u:
                u.update(fields)
                return dict(u)
            return None

    def list_users(self) -> list[dict]:
        with self._lock:
            out = [dict(u) for u in self.users.values()]
        out.sort(key=lambda u: u.get("created_at") or "", reverse=True)
        return out

    def delete_user(self, user_id: str) -> bool:
        with self._lock:
            u = self.users.pop(user_id, None)
            if not u:
                return False
            email = (u.get("email") or "").lower()
            if email:
                self._by_email.pop(email, None)
            return True


class MemoryKeyStore(KeyStore):
    """Holds opaque wrapped-key blobs only (ADR-002 Option A)."""

    def __init__(self) -> None:
        self._keks: dict[str, dict] = {}
        self._recovery: dict[str, dict] = {}
        self._recovery_confirmed: dict[str, str] = {}
        self._lock = threading.Lock()

    def set_kek_blob(
        self, user_id: str, wrapped_kek_b64: str, kdf_params: dict, salt_b64: str = ""
    ) -> None:
        with self._lock:
            self._keks[user_id] = {
                "wrapped_kek_b64": wrapped_kek_b64,
                "kdf_params": kdf_params,
                # Client-generated Argon2id salt (not secret, ADR-003); stored
                # verbatim so unlock derives the same PWK.
                "salt_b64": salt_b64,
            }

    def get_kek_blob(self, user_id: str) -> dict | None:
        return self._keks.get(user_id)

    def set_recovery_blob(self, user_id: str, wrapped_kek_b64: str, iv_b64: str) -> None:
        with self._lock:
            self._recovery[user_id] = {
                "wrapped_kek_b64": wrapped_kek_b64,
                "iv_b64": iv_b64,
            }

    def get_recovery_blob(self, user_id: str) -> dict | None:
        return self._recovery.get(user_id)

    def set_recovery_confirmed(self, user_id: str, confirmed_at: str) -> None:
        with self._lock:
            self._recovery_confirmed[user_id] = confirmed_at

    def get_recovery_confirmed_at(self, user_id: str) -> str | None:
        return self._recovery_confirmed.get(user_id)

    def delete_user_keys(self, user_id: str) -> None:
        with self._lock:
            self._keks.pop(user_id, None)
            self._recovery.pop(user_id, None)
            self._recovery_confirmed.pop(user_id, None)


class MemoryBlobStore(BlobStore):
    """Ciphertext bytes only, keyed by opaque object keys (I3)."""

    def __init__(self) -> None:
        self._d: dict[str, bytes] = {}
        self._lock = threading.Lock()

    def put(self, object_key: str, data: bytes) -> None:
        with self._lock:
            self._d[object_key] = data

    def get(self, object_key: str) -> bytes | None:
        with self._lock:
            return self._d.get(object_key)

    def delete(self, object_key: str) -> bool:
        with self._lock:
            return self._d.pop(object_key, None) is not None

    def exists(self, object_key: str) -> bool:
        with self._lock:
            return object_key in self._d
