"""Phase 1 acceptance: register → OTP → onboarding keys → MFA → 2-step login
→ refresh rotation → logout blacklist."""
from __future__ import annotations

import base64
import secrets

from fastapi.testclient import TestClient

from tests.conftest import full_onboard, register_and_verify


def test_health(client: TestClient):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "success"


def test_register_duplicate_email(client: TestClient):
    body = {"email": "dup@example.com", "password": "long-enough-password", "name": "D"}
    assert client.post("/api/v1/auth/register", json=body).status_code == 201
    assert client.post("/api/v1/auth/register", json=body).status_code == 409


def test_register_short_password_rejected(client: TestClient):
    r = client.post(
        "/api/v1/auth/register",
        json={"email": "shortpw@example.com", "password": "short", "name": "S"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_wrong_otp_fails_then_locks(client: TestClient):
    from app.core.ratelimit import limiter

    ctx = register_and_verify(client, "otplock@example.com")
    email = ctx["email"]
    # New rate-limit window (the registration verify consumed the old one)
    limiter.reset()
    # OTP_MAX_ATTEMPTS = 5 → the 5th wrong attempt trips the account lockout
    for i in range(5):
        r = client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": "000000"})
        if i < 4:
            assert r.status_code == 401
        else:
            assert r.status_code == 403  # locked


def test_onboarding_guards(fresh_app, client: TestClient):
    from fastapi.testclient import TestClient as TC

    app, _ = fresh_app
    c = TC(app)
    ctx = register_and_verify(c, "guard@example.com")
    onb = {"Authorization": f"Bearer {ctx['onboarding_token']}"}

    # onboarding token CAN access onboarding endpoints
    wrapped = base64.b64encode(secrets.token_bytes(48)).decode()
    r = c.post(
        "/api/v1/auth/register-kek",
        headers=onb,
        json={
            "wrapped_kek_b64": wrapped,
            "kdf_params": {"m": 65536, "t": 3, "p": 1},
            "salt_b64": base64.b64encode(secrets.token_bytes(16)).decode(),
        },
    )
    assert r.status_code == 200

    # onboarding token CANNOT access full-scope endpoints (ADR-005)
    r = c.get("/api/v1/auth/me", headers=onb)
    assert r.status_code in (401, 403)

    # no token at all
    assert c.get("/api/v1/auth/me").status_code in (401, 403)


def test_full_onboarding_and_login_happy_path(client: TestClient):
    ctx = full_onboard(client, "happy@example.com")
    h = {"Authorization": f"Bearer {ctx['access_token']}"}
    r = client.get("/api/v1/auth/me", headers=h)
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["email"] == "happy@example.com"
    assert data["onboarding_complete"] is True
    assert data["mfa_status"] == "active"


def test_login_wrong_password(client: TestClient):
    register_and_verify(client, "wrongpw@example.com")
    r = client.post(
        "/api/v1/auth/login",
        json={"email": "wrongpw@example.com", "password": "definitely-not-it"},
    )
    assert r.status_code == 401


def test_refresh_rotation_and_logout(client: TestClient):
    ctx = full_onboard(client, "rotate@example.com")
    # refresh works (cookie set at login/mfa)
    r = client.post("/api/v1/auth/refresh")
    assert r.status_code == 200
    old_access = ctx["access_token"]

    # logout blacklists current jti
    r = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {old_access}"})
    assert r.status_code == 200
    r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {old_access}"})
    assert r.status_code in (401, 403)

    # old refresh cookie was invalidated by logout; refresh now fails
    r = client.post("/api/v1/auth/refresh")
    assert r.status_code in (401, 403)


def test_password_change(client: TestClient):
    ctx = full_onboard(client, "pwchange@example.com")
    h = {"Authorization": f"Bearer {ctx['access_token']}"}
    r = client.post(
        "/api/v1/auth/password/change",
        headers=h,
        json={"old_password": ctx["password"], "new_password": "brand-new-password-99"},
    )
    assert r.status_code == 200
    # old password fails, new works
    assert client.post("/api/v1/auth/login", json={"email": ctx["email"], "password": ctx["password"]}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"email": ctx["email"], "password": "brand-new-password-99"}).status_code == 200


def test_schema_rejects_user_id_field(client: TestClient):
    """I7: user_id in a body is forbidden by extra=forbid."""
    body = {"email": "idortest@example.com", "password": "long-enough-password", "name": "X", "user_id": "usr_999"}
    r = client.post("/api/v1/auth/register", json=body)
    assert r.status_code == 400
