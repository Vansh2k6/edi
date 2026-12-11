"""Postgres implementations of the store Protocols (Supabase-compatible).

Contract parity with app/store/memory.py:
- KV TTLs (M3): lazy expiry on read; `incr` opens the window on the FIRST
  hit and keeps it on later hits; an overwrite without ttl_s clears expiry.
- Users: copy-on-read getters (rows leave the store detached); emails
  case-insensitive via a LOWER(email) unique index.
- Keys: opaque base64 blobs verbatim — nothing here can interpret them
  (ADR-002 Option A, I1/I2).
- Files: client-minted data_id adopted as primary key (H1 contract),
  duplicates raise ValueError (mapped to 409 upstream with blob rollback),
  accessors scope by owner (I7: get_owned/list_owned).

All sync Protocol methods dispatch through the shared AsyncBridge onto a
private background loop; one bridge per process serializes DB work like the
in-memory mode did.
"""

from __future__ import annotations

import hmac
import json
import logging
import re
import secrets
import threading
from datetime import UTC, datetime

from app.store.audit_helpers import GENESIS_HMAC, compute_record_hmac, verify_ordered_rows
from app.store.supabase.db import AsyncBridge

DATA_ID_RE = re.compile(r"^dat_[0-9a-f]{16}$")
SHARE_ID_RE = re.compile(r"^shr_[0-9a-f]{16}$")

# Columns mirrored between records and rows (keeps dict<->row mapping in one place).
_FILE_COLS = (
    "data_id",
    "owner_id",
    "object_key",
    "category",
    "auto_category",
    "confidence",
    "mismatch_flag",
    "size_bytes",
    "filename_ct_b64",
    "filename_iv_b64",
    "wrapped_dek_b64",
    "iv_b64",
    "checksum_sha256",
    "status",
    "risk_score",
    "risk_category",
    "uploaded_at",
    "content_type",
)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


# Columns stored as INTEGER 0/1 — Postgres rejects raw Python bools for them.
_BOOL_COLS = frozenset({"email_verified", "mismatch_flag"})


def _coerce_bool(col: str, v):
    if col in _BOOL_COLS and isinstance(v, bool):
        return int(v)
    return v


class _PgBase:
    def __init__(self, bridge: AsyncBridge) -> None:
        self._bridge = bridge


class SupabaseUserStore(_PgBase):
    """app_user table. Emails are case-insensitive keys; getters return copies."""

    def __init__(self, bridge: AsyncBridge, run) -> None:
        super().__init__(bridge)
        self._run = run  # shared runner: (sql, params) -> list[Row] / write -> None

    async def _create(self, fields: dict) -> dict:
        uid = f"usr_{secrets.token_hex(8)}"
        row = {"user_id": uid, **fields}
        await self._run(
            "INSERT INTO app_user (user_id, email, name, mobile, password_hash,"
            " identity_status, mfa_status, email_verified, backup_code_hashes,"
            " role, created_at) VALUES (:user_id, :email, :name, :mobile,"
            " :password_hash, :identity_status, :mfa_status, :email_verified,"
            " :backup_code_hashes, :role, :created_at)",
            {
                "user_id": uid,
                "email": row.get("email", "").lower(),
                "name": row.get("name"),
                "mobile": row.get("mobile"),
                "password_hash": row.get("password_hash"),
                "identity_status": row.get("identity_status"),
                "mfa_status": row.get("mfa_status"),
                "email_verified": _coerce_bool("email_verified", row.get("email_verified")),
                "backup_code_hashes": json.dumps(row.get("backup_code_hashes") or []),
                "role": row.get("role", "user"),
                "created_at": row.get("created_at") or _now_iso(),
            },
        )
        return dict(row)

    async def _get(self, user_id: str) -> dict | None:
        rows = await self._run("SELECT * FROM app_user WHERE user_id = :u", {"u": user_id})
        return self._to_user(rows[0]) if rows else None

    async def _get_by_email(self, email: str) -> dict | None:
        rows = await self._run(
            "SELECT * FROM app_user WHERE LOWER(email) = :e", {"e": email.lower()}
        )
        return self._to_user(rows[0]) if rows else None

    async def _update(self, user_id: str, fields: dict) -> dict | None:
        cols = []
        params: dict = {"u": user_id}
        for k, v in fields.items():
            name = f"f{len(params)}"
            params[name] = json.dumps(v) if k == "backup_code_hashes" else _coerce_bool(k, v)
            cols.append(f"{k} = :{name}")
        if not cols:
            return await self._get(user_id)
        # Column names come from **fields (internal API, not user input);
        # every value is a bound parameter — S608 is a false positive here.
        rows = await self._run(
            f"UPDATE app_user SET {', '.join(cols)} WHERE user_id = :u RETURNING *",  # noqa: S608
            params,
        )
        return self._to_user(rows[0]) if rows else None

    @staticmethod
    def _to_user(row) -> dict:
        u = dict(row._mapping)  # noqa: SLF001 - SQLAlchemy Row mapping accessor
        if isinstance(u.get("backup_code_hashes"), str):
            u["backup_code_hashes"] = json.loads(u["backup_code_hashes"])
        return u

    # --- Protocol surface (sync, bridge-dispatched) -----------------------
    def create_user(self, **fields) -> dict:
        return self._bridge.run_fn(lambda: self._create(fields))

    def get_user(self, user_id: str) -> dict | None:
        return self._bridge.run_fn(lambda: self._get(user_id))

    def get_user_by_email(self, email: str) -> dict | None:
        return self._bridge.run_fn(lambda: self._get_by_email(email))

    def update_user(self, user_id: str, **fields) -> dict | None:
        return self._bridge.run_fn(lambda: self._update(user_id, fields))

    async def _consume_backup_code(self, user_id: str, code_hash: str) -> bool:
        # Compare-and-swap is atomic in both PostgreSQL and the SQLite test seam.
        for _ in range(3):
            rows = await self._run(
                "SELECT backup_code_hashes FROM app_user WHERE user_id = :u", {"u": user_id}
            )
            if not rows:
                return False
            original = rows[0]._mapping["backup_code_hashes"]  # noqa: SLF001
            codes = json.loads(original or "[]")
            match = next((c for c in codes if hmac.compare_digest(c, code_hash)), None)
            if match is None:
                return False
            codes.remove(match)
            changed = await self._run(
                "UPDATE app_user SET backup_code_hashes = :new WHERE user_id = :u "
                "AND backup_code_hashes = :old RETURNING user_id",
                {"u": user_id, "new": json.dumps(codes), "old": original},
            )
            if changed:
                return True
        return False

    def consume_backup_code(self, user_id: str, code_hash: str) -> bool:
        return self._bridge.run_fn(lambda: self._consume_backup_code(user_id, code_hash))

    async def _list_users(self) -> list[dict]:
        rows = await self._run("SELECT * FROM app_user ORDER BY created_at DESC", {})
        return [self._to_user(r) for r in rows]

    async def _delete_user(self, user_id: str) -> bool:
        rows = await self._run(
            "DELETE FROM app_user WHERE user_id = :u RETURNING user_id", {"u": user_id}
        )
        return bool(rows)

    def list_users(self) -> list[dict]:
        return self._bridge.run_fn(self._list_users)

    def delete_user(self, user_id: str) -> bool:
        return self._bridge.run_fn(lambda: self._delete_user(user_id))


class SupabaseKeyStore(_PgBase):
    """Opaque wrapped-key blobs only (ADR-002 Option A)."""

    def __init__(self, bridge: AsyncBridge, run) -> None:
        super().__init__(bridge)
        self._run = run

    async def _set_kek(self, user_id: str, wrapped: str, params: dict, salt: str) -> None:
        await self._run(
            "INSERT INTO kek_blob (user_id, wrapped_kek_b64, kdf_params, salt_b64)"
            " VALUES (:u, :w, :k, :s)"
            " ON CONFLICT (user_id) DO UPDATE SET wrapped_kek_b64 = :w,"
            " kdf_params = :k, salt_b64 = :s",
            {"u": user_id, "w": wrapped, "k": json.dumps(params or {}), "s": salt},
        )

    async def _get_kek(self, user_id: str) -> dict | None:
        rows = await self._run("SELECT * FROM kek_blob WHERE user_id = :u", {"u": user_id})
        if not rows:
            return None
        m = rows[0]._mapping  # noqa: SLF001
        return {
            "wrapped_kek_b64": m["wrapped_kek_b64"],
            "kdf_params": json.loads(m["kdf_params"] or "{}"),
            "salt_b64": m["salt_b64"] or "",
        }

    async def _set_recovery(self, user_id: str, wrapped: str, iv: str) -> None:
        await self._run(
            "INSERT INTO recovery_blob (user_id, wrapped_kek_b64, iv_b64)"
            " VALUES (:u, :w, :i)"
            " ON CONFLICT (user_id) DO UPDATE SET wrapped_kek_b64 = :w, iv_b64 = :i",
            {"u": user_id, "w": wrapped, "i": iv},
        )

    async def _get_recovery(self, user_id: str) -> dict | None:
        rows = await self._run("SELECT * FROM recovery_blob WHERE user_id = :u", {"u": user_id})
        return dict(rows[0]._mapping) if rows else None  # noqa: SLF001

    async def _set_confirmed(self, user_id: str, confirmed_at: str) -> None:
        await self._run(
            "INSERT INTO recovery_confirmation (user_id, confirmed_at) VALUES (:u, :c)"
            " ON CONFLICT (user_id) DO UPDATE SET confirmed_at = :c",
            {"u": user_id, "c": confirmed_at},
        )

    async def _get_confirmed(self, user_id: str) -> str | None:
        rows = await self._run(
            "SELECT confirmed_at FROM recovery_confirmation WHERE user_id = :u", {"u": user_id}
        )
        return rows[0]._mapping["confirmed_at"] if rows else None  # noqa: SLF001

    # --- Protocol surface --------------------------------------------------
    def set_kek_blob(
        self, user_id: str, wrapped_kek_b64: str, kdf_params: dict, salt_b64: str = ""
    ) -> None:
        self._bridge.run_fn(lambda: self._set_kek(user_id, wrapped_kek_b64, kdf_params, salt_b64))

    def get_kek_blob(self, user_id: str) -> dict | None:
        return self._bridge.run_fn(lambda: self._get_kek(user_id))

    def set_recovery_blob(self, user_id: str, wrapped_kek_b64: str, iv_b64: str) -> None:
        self._bridge.run_fn(lambda: self._set_recovery(user_id, wrapped_kek_b64, iv_b64))

    def get_recovery_blob(self, user_id: str) -> dict | None:
        return self._bridge.run_fn(lambda: self._get_recovery(user_id))

    def set_recovery_confirmed(self, user_id: str, confirmed_at: str) -> None:
        self._bridge.run_fn(lambda: self._set_confirmed(user_id, confirmed_at))

    def get_recovery_confirmed_at(self, user_id: str) -> str | None:
        return self._bridge.run_fn(lambda: self._get_confirmed(user_id))

    async def _delete_user_keys(self, user_id: str) -> None:
        for tbl in ("kek_blob", "recovery_blob", "recovery_confirmation"):
            await self._run(f"DELETE FROM {tbl} WHERE user_id = :u", {"u": user_id})  # noqa: S608

    def delete_user_keys(self, user_id: str) -> None:
        self._bridge.run_fn(lambda: self._delete_user_keys(user_id))


class SupabaseKVStore(_PgBase):
    """kv_entry table — Redis-like TTL semantics per the M3 contract."""

    def __init__(self, bridge: AsyncBridge, run) -> None:
        super().__init__(bridge)
        self._run = run

    async def _get(self, key: str) -> str | None:
        rows = await self._run("SELECT value, expires_at FROM kv_entry WHERE key = :k", {"k": key})
        if not rows:
            return None
        exp = rows[0]._mapping["expires_at"]  # noqa: SLF001
        if exp is not None and exp <= _now_iso():
            await self._run("DELETE FROM kv_entry WHERE key = :k", {"k": key})
            return None
        return rows[0]._mapping["value"]  # noqa: SLF001

    async def _set(self, key: str, value: str, ttl_s: int | None) -> None:
        exp = None if ttl_s is None else _iso_after(ttl_s)
        await self._run(
            "INSERT INTO kv_entry (key, value, expires_at) VALUES (:k, :v, :e)"
            " ON CONFLICT (key) DO UPDATE SET value = :v, expires_at = :e",
            {"k": key, "v": value, "e": exp},
        )

    async def _pop(self, key: str) -> str | None:
        rows = await self._run(
            "DELETE FROM kv_entry WHERE key = :k RETURNING value, expires_at", {"k": key}
        )
        if not rows:
            return None
        m = rows[0]._mapping  # noqa: SLF001
        exp = m["expires_at"]
        if exp is not None and exp <= _now_iso():
            return None
        return m["value"]

    async def _incr(self, key: str, ttl_s: int | None) -> int:
        now = _now_iso()
        new_exp = _iso_after(ttl_s) if ttl_s is not None else None
        # Single-statement upsert: a lazily-expired row (expired_at in the
        # past, not yet deleted — MemoryKV parity) restarts at 1 and re-opens
        # the window; a live row increments and keeps its window (first hit
        # opens it, later hits keep it — M3 semantics).
        rows = await self._run(
            "INSERT INTO kv_entry (key, value, expires_at) VALUES (:k, '1', :e)"
            " ON CONFLICT (key) DO UPDATE SET"
            "   value = CASE"
            "     WHEN kv_entry.expires_at IS NOT NULL AND kv_entry.expires_at <= :now"
            "     THEN '1'"
            "     ELSE CAST(CAST(kv_entry.value AS INTEGER) + 1 AS TEXT) END,"
            "   expires_at = CASE"
            "     WHEN kv_entry.expires_at IS NOT NULL AND kv_entry.expires_at <= :now"
            "     THEN :e"
            "     ELSE COALESCE(kv_entry.expires_at, :e) END"
            " RETURNING value",
            {"k": key, "e": new_exp, "now": now},
        )
        return int(rows[0]._mapping["value"])  # noqa: SLF001

    # --- Protocol surface --------------------------------------------------
    def get(self, key: str) -> str | None:
        return self._bridge.run_fn(lambda: self._get(key))

    def set(self, key: str, value: str, ttl_s: int | None = None) -> None:
        self._bridge.run_fn(lambda: self._set(key, value, ttl_s))

    def pop(self, key: str) -> str | None:
        return self._bridge.run_fn(lambda: self._pop(key))

    def incr(self, key: str, ttl_s: int | None = None) -> int:
        return self._bridge.run_fn(lambda: self._incr(key, ttl_s))


def _iso_after(seconds: int) -> str:
    from datetime import timedelta

    return (datetime.now(UTC) + timedelta(seconds=seconds)).isoformat()


class SupabaseFileRegistry(_PgBase):
    """vault_file table — H1 contract (client-minted data_id, dup -> ValueError)."""

    def __init__(self, bridge: AsyncBridge, run) -> None:
        super().__init__(bridge)
        self._run = run

    async def _create(self, fields: dict) -> dict:
        data_id = fields.get("data_id")
        if data_id is None:
            data_id = f"dat_{secrets.token_hex(8)}"
        elif not DATA_ID_RE.fullmatch(data_id):
            raise ValueError(f"malformed data_id: {data_id!r}")
        record = {"data_id": data_id, **fields}
        for k in list(record):
            record[k] = _coerce_bool(k, record[k])
        try:
            await self._run(
                "INSERT INTO vault_file ("  # noqa: S608 — _FILE_COLS is a module constant
                + ", ".join(_FILE_COLS)
                + ") VALUES ("
                + ", ".join(f":{c}" for c in _FILE_COLS)
                + ")",
                {c: record.get(c) for c in _FILE_COLS},
            )
        except Exception as e:  # noqa: BLE001 - mapped to 409/422 upstream
            if "UNIQUE" in str(e) or "duplicate key" in str(e):
                raise ValueError(f"duplicate data_id: {data_id}") from e
            raise
        return record

    async def _get_owned(self, data_id: str, owner_id: str) -> dict | None:
        rows = await self._run(
            "SELECT * FROM vault_file WHERE data_id = :d AND owner_id = :o",
            {"d": data_id, "o": owner_id},
        )
        return dict(rows[0]._mapping) if rows else None  # noqa: SLF001 - I7: owner-scoped

    async def _list_owned(
        self, owner_id: str, category: str | None, status: str | None, sort: str
    ) -> list[dict]:
        where = ["owner_id = :o"]
        params: dict = {"o": owner_id}
        if category is not None:
            params["c"] = category
            where.append("category = :c")
        if status is not None:
            params["s"] = status
            where.append("status = :s")
        key = sort.lstrip("-")
        reverse = sort.startswith("-")
        if key not in {"uploaded_at", "size_bytes", "risk_score"}:
            key, reverse = "uploaded_at", True
        order = f"{'DESC' if reverse else 'ASC'} NULLS LAST"
        # `key` is whitelisted to {uploaded_at, size_bytes, risk_score} above;
        # values are bound — S608 is a false positive here.
        rows = await self._run(
            "SELECT * FROM vault_file WHERE "  # noqa: S608
            + " AND ".join(where)
            + f" ORDER BY {key} {order}",
            params,
        )
        return [dict(r._mapping) for r in rows]  # noqa: SLF001

    async def _update(self, data_id: str, fields: dict) -> dict | None:
        cols = []
        params: dict = {"d": data_id}
        for k, v in fields.items():
            name = f"f{len(params)}"
            params[name] = _coerce_bool(k, v)
            cols.append(f"{k} = :{name}")
        if not cols:
            return None
        # Column names come from **fields (internal API, not user input);
        # every value is a bound parameter — S608 is a false positive here.
        rows = await self._run(
            "UPDATE vault_file SET "  # noqa: S608 - columns are internal, values are bound
            + ", ".join(cols)
            + " WHERE data_id = :d RETURNING *",
            params,
        )
        return dict(rows[0]._mapping) if rows else None  # noqa: SLF001

    async def _delete(self, data_id: str) -> bool:
        rows = await self._run(
            "DELETE FROM vault_file WHERE data_id = :d RETURNING data_id", {"d": data_id}
        )
        return bool(rows)

    # --- Protocol surface (FileRegistry is a concrete class, not Protocol) --
    def create(self, **fields) -> dict:
        return self._bridge.run_fn(lambda: self._create(fields))

    def get_owned(self, data_id: str, owner_id: str) -> dict | None:
        return self._bridge.run_fn(lambda: self._get_owned(data_id, owner_id))

    def list_owned(
        self,
        owner_id: str,
        category: str | None = None,
        status: str | None = None,
        sort: str = "-uploaded_at",
    ) -> list[dict]:
        return self._bridge.run_fn(lambda: self._list_owned(owner_id, category, status, sort))

    def update(self, data_id: str, **fields) -> dict | None:
        return self._bridge.run_fn(lambda: self._update(data_id, fields))

    def delete(self, data_id: str) -> bool:
        return self._bridge.run_fn(lambda: self._delete(data_id))


class SupabaseShareStore(_PgBase):
    """share + share_item tables (Phase 4, handbook §15).

    Contract parity with the memory `ShareRegistry`:
    - Client-minted share_id adopted verbatim; duplicates -> ValueError.
    - Owner accessors scope by owner_id (I7).
    - `get_active` folds expiry + revocation into the SELECT and compares
      the proof constant-time; every failure reads as None (SEC-08).
    """

    def __init__(self, bridge: AsyncBridge, run) -> None:
        super().__init__(bridge)
        self._run = run

    async def _create(self, fields: dict) -> dict:
        share_id = fields.get("share_id")
        if share_id is None:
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
            "created_at": fields.get("created_at") or _now_iso(),
        }
        try:
            await self._run(
                "INSERT INTO share (share_id, owner_id, share_key_hash, "  # noqa: S608
                "permission_type, recipient_label, access_mode, expires_at, "
                "revoked_at, consumed_at, access_count, last_device, "
                "last_accessed_at, created_at) "
                "VALUES (:s, :o, :h, :p, :rl, :am, :e, :r, :ca, :a, :ld, :la, :c)",
                {
                    "s": share_id,
                    "o": record["owner_id"],
                    "h": record["share_key_hash"],
                    "p": record["permission_type"],
                    "rl": record["recipient_label"],
                    "am": record["access_mode"],
                    "e": record["expires_at"],
                    "r": record["revoked_at"],
                    "ca": record["consumed_at"],
                    "a": record["access_count"],
                    "ld": record["last_device"],
                    "la": record["last_accessed_at"],
                    "c": record["created_at"],
                },
            )
            for it in items:
                await self._run(
                    "INSERT INTO share_item (share_id, data_id, rewrapped_dek_b64) "
                    "VALUES (:s, :d, :r)",
                    {"s": share_id, "d": it["data_id"], "r": it["rewrapped_dek_b64"]},
                )
        except Exception as e:  # noqa: BLE001 - mapped to 409/422 upstream
            if "UNIQUE" in str(e) or "duplicate key" in str(e):
                raise ValueError(f"duplicate share_id: {share_id}") from e
            # No FK constraints in the dialect-safe DDL; drop a half-written
            # share so a failed create leaves no orphan row.
            try:
                await self._run(
                    "DELETE FROM share WHERE share_id = :s AND owner_id = :o",
                    {"s": share_id, "o": record["owner_id"]},
                )
            except Exception:  # noqa: BLE001 - best-effort cleanup
                logging.getLogger(__name__).warning(
                    "Best-effort cleanup failed for share %s", share_id
                )
            raise
        return {
            **record,
            "data_ids": [it["data_id"] for it in items],
            "item_count": len(items),
        }

    async def _items(self, share_id: str) -> list[dict]:
        rows = await self._run(
            "SELECT data_id, rewrapped_dek_b64 FROM share_item WHERE share_id = :s",
            {"s": share_id},
        )
        return [dict(r._mapping) for r in rows]  # noqa: SLF001

    async def _list_owned(self, owner_id: str) -> list[dict]:
        rows = await self._run(
            "SELECT * FROM share WHERE owner_id = :o ORDER BY created_at DESC",
            {"o": owner_id},
        )
        item_rows = await self._run(
            "SELECT si.share_id, si.data_id FROM share_item si "
            "JOIN share s ON s.share_id = si.share_id WHERE s.owner_id = :o",
            {"o": owner_id},
        )
        by_share: dict[str, list[str]] = {}
        for ir in item_rows:
            m = ir._mapping  # noqa: SLF001
            by_share.setdefault(m["share_id"], []).append(m["data_id"])
        out: list[dict] = []
        for r in rows:
            rec = dict(r._mapping)  # noqa: SLF001
            dids = by_share.get(rec["share_id"], [])
            out.append({**rec, "data_ids": dids, "item_count": len(dids)})
        return out

    async def _get_owned(self, share_id: str, owner_id: str) -> dict | None:
        rows = await self._run(
            "SELECT * FROM share WHERE share_id = :s AND owner_id = :o",
            {"s": share_id, "o": owner_id},
        )
        if not rows:
            return None
        record = dict(rows[0]._mapping)  # noqa: SLF001 - owner-scoped
        items = await self._items(share_id)
        return {
            **record,
            "items": items,
            "data_ids": [it["data_id"] for it in items],
            "item_count": len(items),
        }

    async def _revoke(self, share_id: str, owner_id: str, revoked_at: str) -> bool:
        rows = await self._run(
            "UPDATE share SET revoked_at = :r WHERE share_id = :s AND owner_id = :o "
            "AND revoked_at IS NULL RETURNING share_id",
            {"r": revoked_at, "s": share_id, "o": owner_id},
        )
        return bool(rows)

    async def _get_active(self, share_id: str, proof_hex: str, now: str) -> dict | None:
        rows = await self._run(
            "SELECT * FROM share WHERE share_id = :s "
            "AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at > :n",
            {"s": share_id, "n": now},
        )
        if not rows:
            return None
        record = dict(rows[0]._mapping)  # noqa: SLF001
        stored = record.get("share_key_hash") or ""
        if not proof_hex or not hmac.compare_digest(stored, proof_hex):
            return None
        items = await self._items(share_id)
        return {**record, "items": items, "item_count": len(items)}

    async def _increment_access(self, share_id: str) -> None:
        await self._run(
            "UPDATE share SET access_count = access_count + 1 WHERE share_id = :s",
            {"s": share_id},
        )

    async def _update_owned(self, share_id: str, owner_id: str, fields: dict) -> dict | None:
        existing = await self._get_owned(share_id, owner_id)
        if not existing or existing.get("revoked_at") is not None:
            return None
        sets: list[str] = []
        params: dict = {"s": share_id, "o": owner_id}
        if "access_mode" in fields:
            sets.append("access_mode = :am")
            sets.append("consumed_at = NULL")
            params["am"] = fields["access_mode"]
        if "recipient_label" in fields:
            sets.append("recipient_label = :rl")
            params["rl"] = fields["recipient_label"]
        if "expires_at" in fields:
            sets.append("expires_at = :ex")
            params["ex"] = fields["expires_at"]
        if sets:
            await self._run(
                f"UPDATE share SET {', '.join(sets)} "  # noqa: S608
                "WHERE share_id = :s AND owner_id = :o AND revoked_at IS NULL",
                params,
            )
        return await self._get_owned(share_id, owner_id)

    async def _record_access(
        self, share_id: str, device_name: str, accessed_at: str, consume: bool
    ) -> None:
        if consume:
            await self._run(
                "UPDATE share SET access_count = access_count + 1, "
                "last_device = :d, last_accessed_at = :a, consumed_at = :a "
                "WHERE share_id = :s",
                {"s": share_id, "d": device_name, "a": accessed_at},
            )
        else:
            await self._run(
                "UPDATE share SET access_count = access_count + 1, "
                "last_device = :d, last_accessed_at = :a WHERE share_id = :s",
                {"s": share_id, "d": device_name, "a": accessed_at},
            )

    # --- Protocol surface ---------------------------------------------------
    def create(self, **fields) -> dict:
        return self._bridge.run_fn(lambda: self._create(fields))

    def list_owned(self, owner_id: str) -> list[dict]:
        return self._bridge.run_fn(lambda: self._list_owned(owner_id))

    def get_owned(self, share_id: str, owner_id: str) -> dict | None:
        return self._bridge.run_fn(lambda: self._get_owned(share_id, owner_id))

    def revoke(self, share_id: str, owner_id: str, revoked_at: str) -> bool:
        return self._bridge.run_fn(lambda: self._revoke(share_id, owner_id, revoked_at))

    def get_active(self, share_id: str, proof_hex: str, now: str) -> dict | None:
        return self._bridge.run_fn(lambda: self._get_active(share_id, proof_hex, now))

    def increment_access(self, share_id: str) -> None:
        self._bridge.run_fn(lambda: self._increment_access(share_id))

    def update_owned(self, share_id: str, owner_id: str, **fields) -> dict | None:
        return self._bridge.run_fn(lambda: self._update_owned(share_id, owner_id, fields))

    def record_access(
        self, share_id: str, device_name: str, accessed_at: str, consume: bool
    ) -> None:
        self._bridge.run_fn(
            lambda: self._record_access(share_id, device_name, accessed_at, consume)
        )

    async def _delete_owned(self, owner_id: str) -> int:
        rows = await self._run("SELECT share_id FROM share WHERE owner_id = :o", {"o": owner_id})
        sids = [r._mapping["share_id"] for r in rows]  # noqa: SLF001
        for sid in sids:
            await self._run("DELETE FROM share_item WHERE share_id = :s", {"s": sid})
            await self._run("DELETE FROM share WHERE share_id = :s", {"s": sid})
        return len(sids)

    def delete_owned(self, owner_id: str) -> int:
        return self._bridge.run_fn(lambda: self._delete_owned(owner_id))


class SupabaseAuditStore(_PgBase):
    """Hash-chained audit_trail + security_alert tables."""

    def __init__(self, bridge: AsyncBridge, run) -> None:
        super().__init__(bridge)
        self._run = run
        self._seq_lock = threading.Lock()

    async def _get_or_create_subject(self, user_id: str) -> str:
        rows = await self._run(
            "SELECT subject_ref FROM audit_subject WHERE user_id = :u", {"u": user_id}
        )
        if rows:
            return rows[0]._mapping["subject_ref"]  # noqa: SLF001
        ref = f"sub_{secrets.token_hex(8)}"
        await self._run(
            "INSERT INTO audit_subject (user_id, subject_ref) VALUES (:u, :r)",
            {"u": user_id, "r": ref},
        )
        return ref

    async def _get_subject(self, user_id: str) -> str | None:
        rows = await self._run(
            "SELECT subject_ref FROM audit_subject WHERE user_id = :u", {"u": user_id}
        )
        return rows[0]._mapping["subject_ref"] if rows else None  # noqa: SLF001

    async def _delete_subject(self, user_id: str) -> None:
        await self._run("DELETE FROM audit_subject WHERE user_id = :u", {"u": user_id})

    async def _append(
        self,
        subject_ref: str,
        action: str,
        resource: str,
        at: str,
        ip_hash: str | None,
        payload_str: str,
        hmac_key: bytes,
    ) -> dict:
        rows = await self._run("SELECT seq, hmac FROM audit_trail ORDER BY seq DESC LIMIT 1", {})
        if rows:
            seq = int(rows[0]._mapping["seq"]) + 1  # noqa: SLF001
            prev_hmac = rows[0]._mapping["hmac"]  # noqa: SLF001
        else:
            seq = 1
            prev_hmac = GENESIS_HMAC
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
        audit_id = f"aud_{secrets.token_hex(8)}"
        row = {
            "seq": seq,
            "audit_id": audit_id,
            "subject_ref": subject_ref,
            "action": action,
            "resource": resource,
            "at": at,
            "ip_hash": ip_hash,
            "payload": payload_str,
            "prev_hmac": prev_hmac,
            "hmac": rec_hmac,
        }
        await self._run(
            "INSERT INTO audit_trail "
            "(seq, audit_id, subject_ref, action, resource, at, ip_hash, payload, prev_hmac, hmac) "
            "VALUES (:seq, :audit_id, :subject_ref, :action, :resource, :at, "
            ":ip_hash, :payload, :prev_hmac, :hmac)",
            row,
        )
        return row

    async def _list_events(
        self, subject_ref: str | None, action: str | None, resource: str | None, limit: int
    ) -> list[dict]:
        where: list[str] = []
        params: dict = {"lim": limit}
        if subject_ref is not None:
            where.append("subject_ref = :s")
            params["s"] = subject_ref
        if action is not None:
            where.append("action = :a")
            params["a"] = action
        if resource is not None:
            where.append("resource LIKE :r")
            params["r"] = f"%{resource}%"
        clause = f"WHERE {' AND '.join(where)} " if where else ""
        rows = await self._run(
            f"SELECT * FROM audit_trail {clause}ORDER BY seq DESC LIMIT :lim",  # noqa: S608
            params,
        )
        return [dict(r._mapping) for r in rows]  # noqa: SLF001

    async def _get_event(self, audit_id: str, subject_ref: str | None) -> dict | None:
        rows = await self._run("SELECT * FROM audit_trail WHERE audit_id = :a", {"a": audit_id})
        if not rows:
            return None
        row = dict(rows[0]._mapping)  # noqa: SLF001
        if subject_ref is not None and row["subject_ref"] != subject_ref:
            return None
        return row

    async def _verify_chain(self, hmac_key: bytes) -> dict:
        rows = await self._run("SELECT * FROM audit_trail ORDER BY seq ASC", {})
        return verify_ordered_rows([dict(r._mapping) for r in rows], hmac_key)  # noqa: SLF001

    async def _create_alert(self, row: dict) -> dict:
        await self._run(
            "INSERT INTO security_alert "
            "(alert_id, user_id, severity, alert_type, description, "
            "status, resolution_note, created_at) "
            "VALUES (:alert_id, :user_id, :severity, :alert_type, :description, :status, "
            ":resolution_note, :created_at)",
            row,
        )
        return row

    async def _list_alerts(
        self, user_id: str | None, severity: str | None, status: str | None
    ) -> list[dict]:
        where: list[str] = []
        params: dict = {}
        if user_id is not None:
            where.append("user_id = :u")
            params["u"] = user_id
        if severity is not None:
            where.append("severity = :sev")
            params["sev"] = severity
        if status is not None:
            where.append("status = :st")
            params["st"] = status
        clause = f"WHERE {' AND '.join(where)} " if where else ""
        rows = await self._run(
            f"SELECT * FROM security_alert {clause}ORDER BY created_at DESC",  # noqa: S608
            params,
        )
        return [dict(r._mapping) for r in rows]  # noqa: SLF001

    async def _update_alert(
        self, alert_id: str, user_id: str | None, status: str, resolution_note: str | None
    ) -> dict | None:
        where = "alert_id = :a" + (" AND user_id = :u" if user_id is not None else "")
        params: dict = {"a": alert_id, "st": status}
        if user_id is not None:
            params["u"] = user_id
        set_note = ", resolution_note = :n" if resolution_note is not None else ""
        if resolution_note is not None:
            params["n"] = resolution_note
        rows = await self._run(
            f"UPDATE security_alert SET status = :st{set_note} WHERE {where} RETURNING *",  # noqa: S608
            params,
        )
        return dict(rows[0]._mapping) if rows else None  # noqa: SLF001

    def get_or_create_subject_ref(self, user_id: str) -> str:
        return self._bridge.run_fn(lambda: self._get_or_create_subject(user_id))

    def get_subject_ref(self, user_id: str) -> str | None:
        return self._bridge.run_fn(lambda: self._get_subject(user_id))

    def delete_subject_ref(self, user_id: str) -> None:
        self._bridge.run_fn(lambda: self._delete_subject(user_id))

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
        payload_str = json.dumps(payload or {}, sort_keys=True, separators=(",", ":"))
        with self._seq_lock:
            return self._bridge.run_fn(
                lambda: self._append(
                    subject_ref, action, resource, at, ip_hash, payload_str, hmac_key
                )
            )

    def list_events(
        self,
        *,
        subject_ref: str | None = None,
        action: str | None = None,
        resource: str | None = None,
        limit: int = 200,
    ) -> list[dict]:
        return self._bridge.run_fn(lambda: self._list_events(subject_ref, action, resource, limit))

    def get_event(self, audit_id: str, *, subject_ref: str | None = None) -> dict | None:
        return self._bridge.run_fn(lambda: self._get_event(audit_id, subject_ref))

    def verify_chain(self, hmac_key: bytes) -> dict:
        return self._bridge.run_fn(lambda: self._verify_chain(hmac_key))

    def create_alert(
        self,
        *,
        user_id: str | None,
        severity: str,
        alert_type: str,
        description: str,
        created_at: str,
    ) -> dict:
        row = {
            "alert_id": f"alt_{secrets.token_hex(8)}",
            "user_id": user_id,
            "severity": severity,
            "alert_type": alert_type,
            "description": description,
            "status": "open",
            "resolution_note": None,
            "created_at": created_at,
        }
        return self._bridge.run_fn(lambda: self._create_alert(row))

    def list_alerts(
        self,
        *,
        user_id: str | None = None,
        severity: str | None = None,
        status: str | None = None,
    ) -> list[dict]:
        return self._bridge.run_fn(lambda: self._list_alerts(user_id, severity, status))

    def update_alert(
        self,
        alert_id: str,
        *,
        user_id: str | None,
        status: str,
        resolution_note: str | None = None,
    ) -> dict | None:
        return self._bridge.run_fn(
            lambda: self._update_alert(alert_id, user_id, status, resolution_note)
        )


__all__ = [
    "DATA_ID_RE",
    "SHARE_ID_RE",
    "SupabaseAuditStore",
    "SupabaseFileRegistry",
    "SupabaseKeyStore",
    "SupabaseKVStore",
    "SupabaseShareStore",
    "SupabaseUserStore",
]
