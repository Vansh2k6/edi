"""Central configuration. Values read from env with dev-safe defaults.

Supabase migration note: only this module and the store layer read config;
nothing else in the codebase knows whether the backing store is in-memory
or Supabase (Postgres + Storage).
"""

from __future__ import annotations

import os
from datetime import timedelta


def _load_dotenv() -> None:
    """Load backend/.env (KEY=VALUE lines) if present. Real environment
    variables always win — the file only fills dev defaults (Supabase URL,
    service key, DATABASE_URL). Never committed.

    Under pytest the file is ignored entirely: tests must stay hermetic —
    no network endpoints or cloud credentials leak into the suite (the
    parallel SQLAlchemy layer's memory-SQLite default depends on it too).
    """
    if "PYTEST_CURRENT_TEST" in os.environ or "PYTEST_VERSION" in os.environ:
        return
    path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        ".env",
    )
    if not os.path.isfile(path):
        path = os.path.join(os.path.dirname(os.path.dirname(path)), ".env")
    if not os.path.isfile(path):
        return
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key, value = key.strip(), value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value


_load_dotenv()


def _env_bool(name: str, default: bool = False) -> bool:
    """Read a boolean env flag; accepts 1/true/yes/on (case-insensitive)."""
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


# --- deployment flags (Phase 0) ---
# VAULT_COOKIE_SECURE: set the refresh cookie's Secure attribute (HTTPS).
VAULT_COOKIE_SECURE = _env_bool("VAULT_COOKIE_SECURE", False)
# VAULT_SERVE_SPA: serve frontend/dist with an SPA fallback on the API port.
VAULT_SERVE_SPA = _env_bool("VAULT_SERVE_SPA", False)
# VAULT_ADMIN_EMAILS: comma-separated emails automatically granted role="admin".
ADMIN_EMAILS: frozenset[str] = frozenset(
    e.strip().lower() for e in os.environ.get("VAULT_ADMIN_EMAILS", "").split(",") if e.strip()
)

# Local demonstration mail is captured by MailHog, not returned by the API.
MAIL_BACKEND = os.environ.get("VAULT_MAIL_BACKEND", "smtp")
MAIL_FROM = os.environ.get("VAULT_MAIL_FROM", "Privacy Vault <noreply@vault.local>")
SMTP_HOST = os.environ.get("VAULT_SMTP_HOST", "127.0.0.1")
SMTP_PORT = int(os.environ.get("VAULT_SMTP_PORT", "1025"))
SMTP_STARTTLS = _env_bool("VAULT_SMTP_STARTTLS", False)
SMTP_USERNAME = os.environ.get("VAULT_SMTP_USERNAME", "")
SMTP_PASSWORD = os.environ.get("VAULT_SMTP_PASSWORD", "")
HEAD_USERNAME = os.environ.get("VAULT_HEAD_USERNAME", "head")
HEAD_PASSWORD_HASH = os.environ.get("VAULT_HEAD_PASSWORD_HASH", "")
HEAD_PASSWORD = os.environ.get("VAULT_HEAD_PASSWORD", "")

# --- JWT / auth ---
# Dev-only default; ≥32 bytes for HMAC-SHA256 (PyJWT recommendation). Set
# VAULT_JWT_SECRET in any shared environment.
JWT_SECRET = os.environ.get("VAULT_JWT_SECRET", "dev-only-insecure-secret-0123456789abcdef")
AUDIT_HMAC_KEY = os.environ.get("VAULT_AUDIT_HMAC_KEY", f"audit-{JWT_SECRET}").encode("utf-8")
JWT_ISSUER = "privacy-vault"
ACCESS_TTL = timedelta(minutes=15)
ONBOARDING_TTL = timedelta(minutes=30)
MFA_SESSION_TTL_SECONDS = 5 * 60
REFRESH_TTL = timedelta(days=7)

# --- rate limits (ARCHITECTURE §9) ---
RATE_LIMITS: dict[str, tuple[int, int]] = {
    "register": (3, 60),  # 3/min per IP
    "verify_otp": (5, 60),  # 5/min per IP
    "login": (5, 60),  # 5/min per IP
    "login_mfa": (5, 60),  # 5/min per IP
    "upload": (20, 60),  # 20/min per user
    "download": (30, 60),  # 30/min per user
    "share_create": (10, 60),  # 10/min per user (handbook §15.5)
    "share_access": (60, 60),  # 60/min per IP (public links, §15.5)
    "default": (60, 60),  # 60/min per user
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
    cookie_secure = VAULT_COOKIE_SECURE
    serve_spa = VAULT_SERVE_SPA

    @property
    def is_memory_db(self) -> bool:
        return self.database_url.startswith("sqlite")


settings = _Settings()
