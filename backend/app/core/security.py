"""Auth primitives: password hashing, JWT issue/verify, OTP generation.

Security notes (AGENT.md §3):
- Login passwords hashed with bcrypt; never logged (I8 via logging middleware).
- JWTs carry scope + mfa_verified; jti enables logout blacklist (I4: memory-only
  access tokens client-side).
- Comparisons on secrets use constant-time helpers.
"""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt as pyjwt
from passlib.context import CryptContext

from app.core import config
from app.core.errors import ApiError

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def auth_version(user_id: str) -> int:
    from app.store.container import kv

    return int(kv.get(f"auth_version:{user_id}") or "0")


def revoke_user_sessions(user_id: str) -> None:
    from app.store.container import kv

    kv.incr(f"auth_version:{user_id}")


def backup_code_hash(code: str) -> str:
    import hashlib

    return hashlib.sha256(code.replace("-", "").replace(" ", "").lower().encode()).hexdigest()


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return pwd_context.verify(password, hashed)
    except ValueError:
        return False


def _issue(
    sub: str,
    scope: str,
    mfa_verified: bool,
    ttl: timedelta,
    role: str = "user",
) -> tuple[str, str]:
    now = datetime.now(UTC)
    jti = uuid.uuid4().hex
    payload = {
        "sub": sub,
        "role": role,
        "scope": scope,
        "mfa_verified": mfa_verified,
        "iat": int(now.timestamp()),
        "exp": int((now + ttl).timestamp()),
        "jti": jti,
        "iss": config.JWT_ISSUER,
        "ver": auth_version(sub),
    }
    token = pyjwt.encode(payload, config.JWT_SECRET, algorithm="HS256")
    return token, jti


def issue_onboarding_token(user_id: str) -> str:
    token, _ = _issue(user_id, scope="onboarding", mfa_verified=False, ttl=config.ONBOARDING_TTL)
    return token


def issue_access_token(user_id: str, role: str = "user") -> tuple[str, str]:
    return _issue(user_id, scope="full", mfa_verified=True, ttl=config.ACCESS_TTL, role=role)


def decode_token(token: str) -> dict[str, Any]:
    try:
        payload = pyjwt.decode(
            token,
            config.JWT_SECRET,
            algorithms=["HS256"],
            issuer=config.JWT_ISSUER,
        )
    except pyjwt.ExpiredSignatureError as e:
        raise ApiError("TOKEN_EXPIRED", "Access token expired") from e
    except pyjwt.InvalidTokenError as e:
        raise ApiError("TOKEN_INVALID", "Token invalid or blacklisted") from e
    if int(payload.get("ver", 0)) != auth_version(payload["sub"]):
        raise ApiError("TOKEN_INVALID", "Session expired — sign in again")
    return payload


def generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def constant_time_equals(a: str, b: str) -> bool:
    return secrets.compare_digest(a, b)
