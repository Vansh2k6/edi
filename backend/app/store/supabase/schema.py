"""DDL for the Supabase migration (T1.1 subset — no blobs in tables, I3).

Executed idempotently at startup against the Supabase Postgres when
VAULT_DB_BACKEND=supabase. The same statements run on SQLite for the store
unit tests, so column types stay a dialect-safe subset (expiry is TEXT
ISO-8601 — UTC ISO strings compare correctly as text).

Design notes:
- All wrapped-key material is opaque base64 text (ADR-002 Option A): the
  database holds ciphertext only (I1/I2); no column can hold plaintext.
- Volatile KV rows carry `expires_at` (the M3 Protocol contract); lazy expiry
  on read matches MemoryKV semantics exactly.
- No blob bytes here (I3): file ciphertext lives in Supabase Storage.
"""
from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

_DDL: tuple[str, ...] = (
    # --- users ------------------------------------------------------------
    """CREATE TABLE IF NOT EXISTS app_user (
        user_id         TEXT PRIMARY KEY,
        email           TEXT NOT NULL,
        name            TEXT,
        mobile          TEXT,
        password_hash   TEXT,
        identity_status TEXT,
        mfa_status      TEXT,
        email_verified  INTEGER,
        backup_code_hashes TEXT,
        role            TEXT,
        created_at      TEXT
    )""",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_app_user_email ON app_user (LOWER(email))",
    # --- wrapped-key blobs (opaque; server-blind per ADR-002 Option A) ----
    """CREATE TABLE IF NOT EXISTS kek_blob (
        user_id         TEXT PRIMARY KEY,
        wrapped_kek_b64 TEXT NOT NULL,
        kdf_params      TEXT,
        salt_b64        TEXT
    )""",
    """CREATE TABLE IF NOT EXISTS recovery_blob (
        user_id         TEXT PRIMARY KEY,
        wrapped_kek_b64 TEXT NOT NULL,
        iv_b64          TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS recovery_confirmation (
        user_id      TEXT PRIMARY KEY,
        confirmed_at TEXT NOT NULL
    )""",
    # --- volatile KV (OTPs, lockouts, sessions, blacklist) ----------------
    """CREATE TABLE IF NOT EXISTS kv_entry (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        expires_at TEXT
    )""",
    "CREATE INDEX IF NOT EXISTS ix_kv_entry_expires ON kv_entry (expires_at)",
    # --- vault file metadata (ciphertext pointer only; I3) ----------------
    """CREATE TABLE IF NOT EXISTS vault_file (
        data_id         TEXT PRIMARY KEY,
        owner_id        TEXT NOT NULL,
        object_key      TEXT NOT NULL,
        category        TEXT NOT NULL,
        auto_category   TEXT,
        confidence      REAL,
        mismatch_flag   INTEGER,
        size_bytes      INTEGER,
        filename_ct_b64 TEXT,
        filename_iv_b64 TEXT,
        wrapped_dek_b64 TEXT,
        iv_b64          TEXT,
        checksum_sha256 TEXT,
        status          TEXT,
        risk_score      INTEGER,
        risk_category   TEXT,
        uploaded_at     TEXT,
        content_type    TEXT
    )""",
    "CREATE INDEX IF NOT EXISTS ix_vault_file_owner ON vault_file (owner_id)",
    # --- link shares (Phase 4; revocation/expiry checked in-query, SEC-08) --
    """CREATE TABLE IF NOT EXISTS share (
        share_id         TEXT PRIMARY KEY,
        owner_id         TEXT NOT NULL,
        share_key_hash   TEXT NOT NULL,
        permission_type  TEXT NOT NULL,
        recipient_label  TEXT,
        access_mode      TEXT NOT NULL DEFAULT 'unlimited',
        expires_at       TEXT NOT NULL,
        revoked_at       TEXT,
        consumed_at      TEXT,
        access_count     INTEGER NOT NULL DEFAULT 0,
        last_device      TEXT,
        last_accessed_at TEXT,
        created_at       TEXT NOT NULL
    )""",
    "CREATE INDEX IF NOT EXISTS ix_share_owner ON share (owner_id)",
    """CREATE TABLE IF NOT EXISTS share_item (
        share_id          TEXT NOT NULL,
        data_id           TEXT NOT NULL,
        rewrapped_dek_b64 TEXT NOT NULL,
        PRIMARY KEY (share_id, data_id)
    )""",
    # --- hash-chained audit trail & security alerts (Phase 5) -------------
    """CREATE TABLE IF NOT EXISTS audit_subject (
        user_id     TEXT PRIMARY KEY,
        subject_ref TEXT NOT NULL UNIQUE
    )""",
    """CREATE TABLE IF NOT EXISTS audit_trail (
        seq         INTEGER PRIMARY KEY,
        audit_id    TEXT NOT NULL UNIQUE,
        subject_ref TEXT NOT NULL,
        action      TEXT NOT NULL,
        resource    TEXT NOT NULL,
        at          TEXT NOT NULL,
        ip_hash     TEXT,
        payload     TEXT,
        prev_hmac   TEXT NOT NULL,
        hmac        TEXT NOT NULL
    )""",
    "CREATE INDEX IF NOT EXISTS ix_audit_subject ON audit_trail (subject_ref)",
    """CREATE TABLE IF NOT EXISTS security_alert (
        alert_id        TEXT PRIMARY KEY,
        user_id         TEXT,
        severity        TEXT NOT NULL,
        alert_type      TEXT NOT NULL,
        description     TEXT NOT NULL,
        status          TEXT NOT NULL,
        resolution_note TEXT,
        created_at      TEXT NOT NULL
    )""",
    "CREATE INDEX IF NOT EXISTS ix_alert_user ON security_alert (user_id)",
)


_SHARE_MIGRATIONS: tuple[str, ...] = (
    "ALTER TABLE share ADD COLUMN recipient_label TEXT",
    "ALTER TABLE share ADD COLUMN access_mode TEXT NOT NULL DEFAULT 'unlimited'",
    "ALTER TABLE share ADD COLUMN consumed_at TEXT",
    "ALTER TABLE share ADD COLUMN last_device TEXT",
    "ALTER TABLE share ADD COLUMN last_accessed_at TEXT",
)


async def apply_schema(engine: AsyncEngine) -> None:
    """Create every table if missing. Idempotent — safe on every startup."""
    for stmt in _DDL:
        async with engine.begin() as conn:
            await conn.execute(text(stmt))
    for stmt in _SHARE_MIGRATIONS:
        try:
            async with engine.begin() as conn:
                await conn.execute(text(stmt))
        except Exception as exc:  # noqa: BLE001
            # Column already exists on upgraded databases (SQLite & Postgres).
            if "duplicate" not in str(exc).lower() and "already exists" not in str(exc).lower():
                raise


def table_names() -> list[str]:
    """Introspection helper for diagnostics/tests."""
    names: list[str] = []
    for s in _DDL:
        if s.upper().startswith("CREATE TABLE"):
            names.append(s.split()[4])  # CREATE TABLE IF NOT EXISTS <name>
    return names
