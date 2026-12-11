"""FastAPI dependencies: bearer extraction and scope guards (ADR-005).

Scopes:
- onboarding: issued at /verify-otp, 30 min, accepted ONLY by onboarding routes.
- full: issued at /login/mfa; require_user additionally demands mfa_verified.

Every route declares its dependency explicitly (AGENT.md §7). The token
subject is the ONLY source of identity — never a body or path field (I7).
"""

from __future__ import annotations

from typing import Any

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.errors import ApiError
from app.core.security import decode_token
from app.store import kv_defaults
from app.store.container import kv

bearer = HTTPBearer(auto_error=False)


def _blacklisted(jti: str) -> bool:
    return kv.get(kv_defaults.blacklist_key(jti)) is not None


def extract_claims(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> dict[str, Any]:
    if creds is None:
        raise ApiError("TOKEN_INVALID", "Missing bearer token")
    claims = decode_token(creds.credentials)
    if _blacklisted(claims["jti"]):
        raise ApiError("TOKEN_INVALID", "Token blacklisted")
    return claims


def require_onboarding(claims: dict = Depends(extract_claims)) -> str:
    if claims.get("scope") != "onboarding":
        raise ApiError("FORBIDDEN", "Onboarding scope required")
    return claims["sub"]


def require_user(claims: dict = Depends(extract_claims)) -> str:
    if claims.get("scope") != "full":
        raise ApiError("TOKEN_INVALID", "Full-scope token required")
    if not claims.get("mfa_verified"):
        raise ApiError("MFA_REQUIRED", "MFA verification pending")
    return claims["sub"]


def require_onboarding_or_user(claims: dict = Depends(extract_claims)) -> str:
    scope = claims.get("scope")
    if scope == "onboarding":
        return claims["sub"]
    if scope == "full" and claims.get("mfa_verified"):
        return claims["sub"]
    raise ApiError("TOKEN_INVALID", "Authentication required")


def require_admin(claims: dict = Depends(extract_claims)) -> str:
    require_user(claims)
    if claims.get("role") != "admin":
        raise ApiError("FORBIDDEN", "Admin role required")
    return claims["sub"]


def require_fl_head(claims: dict = Depends(extract_claims)) -> str:
    if claims.get("scope") == "fl_head" and claims.get("role") == "fl_head":
        return claims["sub"]
    return require_admin(claims)
