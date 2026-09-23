"""In-memory implementations of the store protocols.

THE SEAM: everything the rest of the codebase touches is `db`, `blobs`,
`kv` typed by the Protocols in store/base.py. Migrating to Supabase means
writing a Postgres/Storage implementation of these protocols and flipping
VAULT_DB_BACKEND / VAULT_BLOB_BACKEND — no call-site changes.
"""
from __future__ import annotations

import threading

from app.store.base import BlobStore, KeyStore, KVStore, UserStore


class MemoryKV(KVStore):
    def __init__(self) -> None:
        self._d: dict[str, str] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> str | None:
        with self._lock:
            return self._d.get(key)

    def set(self, key: str, value: str) -> None:
        with self._lock:
            self._d[key] = value

    def pop(self, key: str) -> str | None:
        with self._lock:
            return self._d.pop(key, None)

    def incr(self, key: str) -> int:
        with self._lock:
            self._d[key] = str(int(self._d.get(key, "0")) + 1)
            return int(self._d[key])


class MemoryUserStore(UserStore):
    """Copy-on-read semantics: getters return copies, updates replace. This
    mirrors how a real DB returns detached rows and avoids shared-mutation
    bugs that a Postgres migration would silently expose."""

    def __init__(self) -> None:
        self.users: dict[str, dict] = {}          # user_id -> record
        self._by_email: dict[str, str] = {}       # lower(email) -> user_id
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

    def update_user(self, user_id: str, **fields) -> dict | None:
        with self._lock:
            u = self.users.get(user_id)
            if u:
                u.update(fields)
                return dict(u)
            return None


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
