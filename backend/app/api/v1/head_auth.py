"""Password-only simulation login. Its scoped tokens cannot access vault APIs."""

from __future__ import annotations

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import extract_claims
from app.core import config
from app.core.envelope import envelope
from app.core.errors import ApiError
from app.core.ratelimit import limiter
from app.core.security import _issue, constant_time_equals, verify_password
from app.store.container import kv
from app.store.kv_defaults import blacklist_key

router = APIRouter(prefix="/head", tags=["simulation login"])
PRINCIPAL = "simulation-head"
COOKIE = "vault_head_refresh"


class HeadLoginIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=128)


def _session(response: Response):
    token, _jti = _issue(PRINCIPAL, "fl_head", False, timedelta(hours=8), "fl_head")
    refresh = secrets.token_urlsafe(32)
    kv.set(f"head_refresh:{refresh}", "1", ttl_s=7 * 86400)
    response.set_cookie(
        COOKIE,
        refresh,
        httponly=True,
        secure=config.VAULT_COOKIE_SECURE,
        samesite="strict",
        path="/api/v1/head",
        max_age=7 * 86400,
    )
    return envelope({"access_token": token, "principal": PRINCIPAL})


@router.post("/login")
def login(body: HeadLoginIn, request: Request, response: Response):
    ip = request.client.host if request.client else "unknown"
    if not limiter.allow(f"head_login:{ip}", 5, 60):
        raise ApiError("RATE_LIMITED", "Too many sign-in attempts. Try again shortly.")
    if not (config.HEAD_PASSWORD_HASH or config.HEAD_PASSWORD):
        raise ApiError("FORBIDDEN", "Head sign-in is not configured by the operator")
    valid_password = (
        verify_password(body.password, config.HEAD_PASSWORD_HASH)
        if config.HEAD_PASSWORD_HASH
        else constant_time_equals(body.password, config.HEAD_PASSWORD)
    )
    if not constant_time_equals(body.username, config.HEAD_USERNAME) or not valid_password:
        raise ApiError("TOKEN_INVALID", "Username or password incorrect")
    return _session(response)


@router.post("/refresh")
def refresh(request: Request, response: Response):
    value = request.cookies.get(COOKIE, "")
    if not value or kv.pop(f"head_refresh:{value}") is None:
        raise ApiError("TOKEN_INVALID", "Sign in to the Head console")
    return _session(response)


@router.post("/logout")
def logout(request: Request, response: Response, claims: dict = Depends(extract_claims)):
    if claims.get("scope") != "fl_head":
        raise ApiError("FORBIDDEN", "Head session required")
    value = request.cookies.get(COOKIE, "")
    kv.pop(f"head_refresh:{value}")
    kv.set(blacklist_key(claims["jti"]), "1", ttl_s=8 * 3600)
    response.delete_cookie(COOKIE, path="/api/v1/head")
    return envelope({"signed_out": True})
