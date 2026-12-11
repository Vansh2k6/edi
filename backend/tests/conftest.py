"""Shared fixtures. Fresh store instances per test (module reload) — tests
are isolated by construction, which the IDOR harness relies on."""

from __future__ import annotations

import importlib
import re

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def fresh_app(monkeypatch):
    """Reload the full app chain with pristine in-memory stores.

    Order matters: container → deps → routers (auth, vault, shares) → v1 → main,
    so every module rebinds to the fresh store instances. Every router
    module that imports `container` at module scope MUST be reloaded, or it
    silently keeps stale stores from the previous test. The rate limiter is
    reset too.
    """
    monkeypatch.setenv("VAULT_DB_BACKEND", "memory")
    monkeypatch.setenv("VAULT_BLOB_BACKEND", "memory")
    from app.core import config
    from app.services.mail import outbox

    monkeypatch.setattr(config, "MAIL_BACKEND", "memory")
    outbox.clear()
    import app.api.deps as deps
    import app.api.v1 as v1
    import app.api.v1.admin as admin
    import app.api.v1.audit as audit_api
    import app.api.v1.auth as auth
    import app.api.v1.fl as fl_api
    import app.api.v1.head_auth as head_auth
    import app.api.v1.risk as risk_api
    import app.api.v1.shares as shares
    import app.api.v1.vault as vault
    import app.main as main
    import app.services.audit as audit_svc
    import app.services.fl.coordinator as fl_coord
    import app.services.fl.events as fl_events
    import app.services.fl.localnode as fl_localnode
    import app.services.fl.session as fl_session
    import app.services.fl.transport as fl_transport
    import app.services.risk as risk_svc
    import app.store.container as container
    from app.core.ratelimit import limiter

    importlib.reload(container)
    importlib.reload(deps)
    importlib.reload(audit_svc)
    importlib.reload(risk_svc)
    importlib.reload(fl_transport)
    importlib.reload(fl_events)
    importlib.reload(fl_session)
    importlib.reload(fl_localnode)
    importlib.reload(fl_coord)
    importlib.reload(auth)
    importlib.reload(vault)
    importlib.reload(shares)
    importlib.reload(risk_api)
    importlib.reload(audit_api)
    importlib.reload(admin)
    importlib.reload(fl_api)
    importlib.reload(head_auth)
    importlib.reload(v1)
    importlib.reload(main)
    limiter.reset()
    return main.app, container


@pytest.fixture()
def client(fresh_app):
    app, _ = fresh_app
    return TestClient(app)


@pytest.fixture()
def container(fresh_app):
    _, container = fresh_app
    return container


def otp_from_outbox(email: str) -> str:
    from app.services.mail import outbox

    message = next(m for m in reversed(outbox) if m["To"] == email)
    return re.search(r"code: (\d{6})", message.get_content())[1]


def register_and_verify(
    client: TestClient, email="alice@example.com", password="correct-horse-battery"
) -> dict:
    """Helper: register + verify OTP, returns onboarding context."""
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "name": "Alice"},
    )
    assert r.status_code == 201, r.text
    otp = otp_from_outbox(email)
    r = client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": otp})
    assert r.status_code == 200, r.text
    return {
        "email": email,
        "password": password,
        "onboarding_token": r.json()["data"]["access_token"],
    }


def enroll_mfa(client: TestClient, token: str) -> list[str]:
    """Enroll + verify TOTP with a live-code helper; returns backup codes."""
    import pyotp

    h = {"Authorization": f"Bearer {token}"}
    r = client.post("/api/v1/auth/mfa/enroll", headers=h)
    assert r.status_code == 200, r.text
    secret = r.json()["data"]["secret"]
    code = pyotp.TOTP(secret).now()
    r = client.post("/api/v1/auth/mfa/verify", headers=h, json={"totp_code": code})
    assert r.status_code == 200, r.text
    return r.json()["data"]["backup_codes"]


def enroll_mfa_capture_secret(client: TestClient, token: str) -> str:
    """Enroll TOTP and return the raw secret (for live-code logins in tests)."""
    import pyotp

    h = {"Authorization": f"Bearer {token}"}
    r = client.post("/api/v1/auth/mfa/enroll", headers=h)
    assert r.status_code == 200, r.text
    secret = r.json()["data"]["secret"]
    code = pyotp.TOTP(secret).now()
    r = client.post("/api/v1/auth/mfa/verify", headers=h, json={"totp_code": code})
    assert r.status_code == 200, r.text
    return secret


def totp_now(secret: str) -> str:
    """Live TOTP code for a captured secret (test convenience)."""
    import pyotp

    return pyotp.TOTP(secret).now()


def full_onboard(client: TestClient, email="alice@example.com") -> dict:
    """Register → verify → keys → recovery → MFA → login. Returns access context."""
    import base64
    import secrets

    ctx = register_and_verify(client, email)
    h = {"Authorization": f"Bearer {ctx['onboarding_token']}"}
    wrapped = base64.b64encode(secrets.token_bytes(48)).decode()
    salt = base64.b64encode(secrets.token_bytes(16)).decode()
    assert (
        client.post(
            "/api/v1/auth/register-kek",
            headers=h,
            json={
                "wrapped_kek_b64": wrapped,
                "kdf_params": {"m": 65536, "t": 3, "p": 1},
                "salt_b64": salt,
            },
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/auth/register-recovery",
            headers=h,
            json={
                "wrapped_kek_b64": wrapped,
                "iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
            },
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/auth/recovery/confirm",
            headers=h,
            json={"confirmed_at": "2026-09-24T00:00:00Z"},
        ).status_code
        == 200
    )
    codes = enroll_mfa(client, ctx["onboarding_token"])

    # two-step login
    r = client.post("/api/v1/auth/login", json={"email": ctx["email"], "password": ctx["password"]})
    assert r.status_code == 200, r.text
    session_token = r.json()["data"]["session_token"]
    # Re-derive a live code from the active secret stored server-side for test only:
    # instead use a backup code (single-use) — simpler and deterministic.
    r = client.post(
        "/api/v1/auth/login/mfa", json={"session_token": session_token, "backup_code": codes[0]}
    )
    assert r.status_code == 200, r.text
    ctx["access_token"] = r.json()["data"]["access_token"]
    ctx["backup_codes_left"] = codes[1:]
    return ctx
