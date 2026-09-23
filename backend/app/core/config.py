"""Central configuration. Values read from env with dev-safe defaults.

Supabase migration note: only this module and the store layer read config;
nothing else in the codebase knows whether the backing store is in-memory
or Supabase (Postgres + Storage).
"""
from __future__ import annotations

import os
from datetime import timedelta

# --- JWT / auth ---
# Dev-only default; ≥32 bytes for HMAC-SHA256 (PyJWT recommendation). Set
# VAULT_JWT_SECRET in any shared environment.
JWT_SECRET = os.environ.get("VAULT_JWT_SECRET", "dev-only-insecure-secret-0123456789abcdef")
JWT_ISSUER = "privacy-vault"
ACCESS_TTL = timedelta(minutes=15)
ONBOARDING_TTL = timedelta(minutes=30)
MFA_SESSION_TTL_SECONDS = 5 * 60
REFRESH_TTL = timedelta(days=7)

# --- rate limits (ARCHITECTURE §9) ---
RATE_LIMITS: dict[str, tuple[int, int]] = {
    "register": (3, 60),        # 3/min per IP
    "verify_otp": (5, 60),      # 5/min per IP
    "login": (5, 60),           # 5/min per IP
    "login_mfa": (5, 60),       # 5/min per IP
    "upload": (20, 60),         # 20/min per user
    "download": (30, 60),       # 30/min per user
    "default": (60, 60),        # 60/min per user
}
LOGIN_LOCKOUT_THRESHOLD = 10
LOGIN_LOCKOUT_SECONDS = 15 * 60

# --- OTP ---
OTP_TTL_SECONDS = 10 * 60
OTP_MAX_ATTEMPTS = 5
OTP_LOCKOUT_SECONDS = 15 * 60

# --- uploads ---
MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB per ADR-001
ALLOWED_MIME_PREFIXES = ("image/", "text/", "application/pdf")

# --- storage backend (in-memory now, Supabase later) ---
BLOB_BACKEND = os.environ.get("VAULT_BLOB_BACKEND", "memory")
DB_BACKEND = os.environ.get("VAULT_DB_BACKEND", "memory")


class _Settings:
    """Compat surface for the SQLAlchemy/async layer (app.core.db).
    Memory = aiosqlite :memory: by default; Supabase/Postgres via DATABASE_URL."""

    database_url = os.environ.get("DATABASE_URL", "sqlite+aiosqlite:///:memory:")

    @property
    def is_memory_db(self) -> bool:
        return self.database_url.startswith("sqlite")


settings = _Settings()
