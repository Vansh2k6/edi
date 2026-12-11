"""Phase 0 flags: refresh-cookie Secure and single-port SPA serving."""

from __future__ import annotations

import base64
import secrets
from pathlib import Path

import pyotp
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core import config
from app.main import mount_spa
from tests.conftest import otp_from_outbox

EMAIL = "flag@example.com"
PASSWORD = "correct-horse-battery"


def _login_for_cookie(client: TestClient):
    """Full onboarding then login; return the /login/mfa response."""
    r = client.post(
        "/api/v1/auth/register",
        json={"email": EMAIL, "password": PASSWORD, "name": "Flag"},
    )
    otp = otp_from_outbox(EMAIL)
    r = client.post("/api/v1/auth/verify-otp", json={"email": EMAIL, "otp_code": otp})
    token = r.json()["data"]["access_token"]
    h = {"Authorization": f"Bearer {token}"}

    wrapped = base64.b64encode(secrets.token_bytes(48)).decode()
    salt = base64.b64encode(secrets.token_bytes(16)).decode()
    client.post(
        "/api/v1/auth/register-kek",
        headers=h,
        json={
            "wrapped_kek_b64": wrapped,
            "kdf_params": {"m": 65536, "t": 3, "p": 1},
            "salt_b64": salt,
        },
    )
    client.post(
        "/api/v1/auth/register-recovery",
        headers=h,
        json={
            "wrapped_kek_b64": wrapped,
            "iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
        },
    )
    client.post(
        "/api/v1/auth/recovery/confirm",
        headers=h,
        json={"confirmed_at": "2026-09-24T00:00:00Z"},
    )
    r = client.post("/api/v1/auth/mfa/enroll", headers=h)
    secret = r.json()["data"]["secret"]
    r = client.post(
        "/api/v1/auth/mfa/verify", headers=h, json={"totp_code": pyotp.TOTP(secret).now()}
    )
    codes = r.json()["data"]["backup_codes"]

    r = client.post("/api/v1/auth/login", json={"email": EMAIL, "password": PASSWORD})
    session_token = r.json()["data"]["session_token"]
    r = client.post(
        "/api/v1/auth/login/mfa",
        json={"session_token": session_token, "backup_code": codes[0]},
    )
    assert r.status_code == 200, r.text
    return r


def _tmp_dist(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log('vault')", encoding="utf-8")
    (tmp_path / "index.html").write_text("<!doctype html><title>vault</title>", encoding="utf-8")
    return tmp_path


def test_default_flags_are_off() -> None:
    assert config.VAULT_COOKIE_SECURE is False
    assert config.VAULT_SERVE_SPA is False


def test_cookie_secure_flag_true(client, monkeypatch) -> None:
    monkeypatch.setattr(config, "VAULT_COOKIE_SECURE", True)
    response = _login_for_cookie(client)
    header = response.headers.get("set-cookie", "")
    assert "Secure" in header
    assert "HttpOnly" in header
    assert "samesite=strict" in header.lower()
    assert "Path=/api/v1/auth" in header


def test_cookie_secure_flag_false(client, monkeypatch) -> None:
    monkeypatch.setattr(config, "VAULT_COOKIE_SECURE", False)
    response = _login_for_cookie(client)
    header = response.headers.get("set-cookie", "")
    assert "Secure" not in header
    assert "HttpOnly" in header
    assert "samesite=strict" in header.lower()


def test_spa_not_mounted_when_flag_off(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(config, "VAULT_SERVE_SPA", False)
    app = FastAPI()
    assert mount_spa(app, _tmp_dist(tmp_path)) is False
    assert TestClient(app).get("/").status_code == 404


def test_spa_mounts_index_assets_and_keeps_api(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(config, "VAULT_SERVE_SPA", True)
    app = FastAPI()

    @app.get("/health")
    def health():
        return {"ok": True}

    assert mount_spa(app, _tmp_dist(tmp_path)) is True
    client = TestClient(app)
    index = "<!doctype html><title>vault</title>"
    assert client.get("/").text == index
    assert client.get("/vault/files").text == index
    assert client.get("/assets/app.js").text == "console.log('vault')"
    assert client.get("/health").json() == {"ok": True}
    assert client.get("/api/v1/whatever").status_code == 404


def test_spa_missing_index_does_not_mount(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(config, "VAULT_SERVE_SPA", True)
    empty = tmp_path / "dist"
    empty.mkdir()
    assert mount_spa(FastAPI(), empty) is False
