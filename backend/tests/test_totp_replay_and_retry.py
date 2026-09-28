"""Regression tests for bug-hunt B1 (TOTP replay) and B3 (MFA session
consumed on failed codes).

B1: a TOTP code accepted by a successful login must be REJECTED on a second
    login within the same validity window (T1.5 AC: "TOTP replay in same
    window rejected").
B3: a failed TOTP attempt must NOT consume the MFA session — the user can
    retry with a correct code in the same session, and a server-side crash
    after session creation no longer logs the user out of the MFA step.
"""
from __future__ import annotations

import base64
import secrets

import pyotp
from fastapi.testclient import TestClient

from tests.conftest import enroll_mfa_capture_secret, register_and_verify, totp_now


def _onboard(client: TestClient, email: str) -> tuple[dict, str]:
    """register → verify → keys → recovery → MFA. Returns (ctx, totp_secret)."""
    ctx = register_and_verify(client, email)
    h = {"Authorization": f"Bearer {ctx['onboarding_token']}"}
    wrapped = base64.b64encode(secrets.token_bytes(48)).decode()
    salt = base64.b64encode(secrets.token_bytes(16)).decode()
    assert client.post(
        "/api/v1/auth/register-kek",
        headers=h,
        json={"wrapped_kek_b64": wrapped, "kdf_params": {"m": 65536, "t": 3, "p": 1}, "salt_b64": salt},
    ).status_code == 200
    assert client.post(
        "/api/v1/auth/register-recovery",
        headers=h,
        json={"wrapped_kek_b64": wrapped, "iv_b64": base64.b64encode(secrets.token_bytes(12)).decode()},
    ).status_code == 200
    assert client.post(
        "/api/v1/auth/recovery/confirm", headers=h, json={"confirmed_at": "2026-09-24T00:00:00Z"}
    ).status_code == 200
    secret = enroll_mfa_capture_secret(client, ctx["onboarding_token"])
    return ctx, secret


def _login_step(client: TestClient, email: str, password: str) -> str:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["data"]["session_token"]


class TestB3SessionSurvivesFailedAttempt:
    def test_wrong_code_then_correct_code_succeeds_same_session(self, client: TestClient):
        ctx, secret = _onboard(client, "b3-retry@example.com")
        st = _login_step(client, ctx["email"], ctx["password"])

        wrong = client.post(
            "/api/v1/auth/login/mfa", json={"session_token": st, "totp_code": "000000"}
        )
        assert wrong.status_code == 401
        assert wrong.json()["error"]["code"] == "TOKEN_INVALID"

        # The fix: the same session token still works after a wrong code.
        right = client.post(
            "/api/v1/auth/login/mfa",
            json={"session_token": st, "totp_code": totp_now(secret)},
        )
        assert right.status_code == 200, right.text
        assert right.json()["data"]["access_token"]

    def test_failed_attempt_keeps_session_and_does_not_lock_after_one_miss(
        self, client: TestClient
    ):
        ctx, secret = _onboard(client, "b3-nolock@example.com")
        st = _login_step(client, ctx["email"], ctx["password"])
        assert client.post(
            "/api/v1/auth/login/mfa", json={"session_token": st, "totp_code": "999999"}
        ).status_code == 401
        # Not locked after a single miss (attempts=1 <= OTP_MAX_ATTEMPTS).
        r = client.post(
            "/api/v1/auth/login/mfa",
            json={"session_token": st, "totp_code": totp_now(secret)},
        )
        assert r.status_code == 200

    def test_session_consumed_only_on_success(self, client: TestClient):
        from app.store import kv_defaults
        from app.store.container import kv

        ctx, secret = _onboard(client, "b3-pop@example.com")
        st = _login_step(client, ctx["email"], ctx["password"])
        key = kv_defaults.mfa_session_key(st)

        assert kv.get(key) is not None  # alive before success
        assert client.post(
            "/api/v1/auth/login/mfa", json={"session_token": st, "totp_code": "111111"}
        ).status_code == 401
        assert kv.get(key) is not None  # STILL alive after failure (B3)
        assert client.post(
            "/api/v1/auth/login/mfa",
            json={"session_token": st, "totp_code": totp_now(secret)},
        ).status_code == 200
        assert kv.get(key) is None  # consumed exactly once, on success

    def test_used_session_still_rejected_after_success(self, client: TestClient):
        ctx, secret = _onboard(client, "b3-once@example.com")
        st = _login_step(client, ctx["email"], ctx["password"])
        assert client.post(
            "/api/v1/auth/login/mfa",
            json={"session_token": st, "totp_code": totp_now(secret)},
        ).status_code == 200
        # A consumed session must never be reusable (even with a good code).
        r = client.post(
            "/api/v1/auth/login/mfa",
            json={"session_token": st, "totp_code": totp_now(secret)},
        )
        assert r.status_code == 401
        assert r.json()["error"]["code"] == "TOKEN_INVALID"


class TestB1ReplayGuard:
    def test_same_code_rejected_on_second_login_same_window(self, client: TestClient):
        ctx, secret = _onboard(client, "b1-replay@example.com")

        st1 = _login_step(client, ctx["email"], ctx["password"])
        code = totp_now(secret)
        first = client.post(
            "/api/v1/auth/login/mfa", json={"session_token": st1, "totp_code": code}
        )
        assert first.status_code == 200, first.text

        # Replay: same code, brand-new MFA session, same 30s window.
        st2 = _login_step(client, ctx["email"], ctx["password"])
        second = client.post(
            "/api/v1/auth/login/mfa", json={"session_token": st2, "totp_code": code}
        )
        assert second.status_code == 401, second.text
        assert second.json()["error"]["code"] == "TOKEN_INVALID"

    def test_next_window_code_still_accepted(self, client: TestClient):
        """A genuinely NEW code (next 30s step) must not be poisoned by the
        replay guard — the guard blocks only counters <= the last accepted."""
        import app.api.v1.auth as auth_mod

        ctx, secret = _onboard(client, "b1-next@example.com")

        st1 = _login_step(client, ctx["email"], ctx["password"])
        code_now = totp_now(secret)
        assert client.post(
            "/api/v1/auth/login/mfa", json={"session_token": st1, "totp_code": code_now}
        ).status_code == 200

        # Simulate the clock moving to the next 30s window.
        real_now = auth_mod._TOTP_NOW
        auth_mod._TOTP_NOW = lambda: real_now() + 31
        try:
            st2 = _login_step(client, ctx["email"], ctx["password"])
            next_code = pyotp.TOTP(secret).at(real_now() + 31)
            r = client.post(
                "/api/v1/auth/login/mfa", json={"session_token": st2, "totp_code": next_code}
            )
            assert r.status_code == 200, r.text
        finally:
            auth_mod._TOTP_NOW = real_now

    def test_prev_window_code_accepted_once_then_never_again(self, client: TestClient):
        """valid_window=1 historically accepted the previous step's code too;
        the guard keeps that UX but only ONCE per counter."""
        import app.api.v1.auth as auth_mod

        ctx, secret = _onboard(client, "b1-prev@example.com")

        # First login happens "30 seconds ago" — accepted counter = N-1.
        real_now = auth_mod._TOTP_NOW
        base_ts = real_now()
        auth_mod._TOTP_NOW = lambda: base_ts - 31
        try:
            st1 = _login_step(client, ctx["email"], ctx["password"])
            prev_code = pyotp.TOTP(secret).at(base_ts - 31)
            first = client.post(
                "/api/v1/auth/login/mfa", json={"session_token": st1, "totp_code": prev_code}
            )
            assert first.status_code == 200, first.text
        finally:
            auth_mod._TOTP_NOW = real_now

        # "Now", the same prev-window code is offered again → replay, blocked.
        st2 = _login_step(client, ctx["email"], ctx["password"])
        replay = client.post(
            "/api/v1/auth/login/mfa", json={"session_token": st2, "totp_code": prev_code}
        )
        assert replay.status_code == 401

        # And a current-window code still works.
        st3 = _login_step(client, ctx["email"], ctx["password"])
        current = client.post(
            "/api/v1/auth/login/mfa",
            json={"session_token": st3, "totp_code": pyotp.TOTP(secret).now()},
        )
        assert current.status_code == 200, current.text

    def test_replay_guard_survives_across_backup_code_logins(self, client: TestClient):
        """Backup-code path must not erase or bypass the TOTP replay memory."""
        ctx, secret = _onboard(client, "b1-mixed@example.com")

        st1 = _login_step(client, ctx["email"], ctx["password"])
        code = totp_now(secret)
        assert client.post(
            "/api/v1/auth/login/mfa", json={"session_token": st1, "totp_code": code}
        ).status_code == 200

        # A backup-code login in between must leave the last-counter intact.
        r = client.post("/api/v1/auth/login", json={"email": ctx["email"], "password": ctx["password"]})
        st2 = r.json()["data"]["session_token"]
        # Fetch one backup code by re-checking stored hashes is not possible
        # from the test side; instead verify the TOTP replay is still blocked
        # after an unrelated failed backup attempt.
        client.post("/api/v1/auth/login/mfa", json={"session_token": st2, "backup_code": "nope123"})
        st3 = _login_step(client, ctx["email"], ctx["password"])
        replay = client.post(
            "/api/v1/auth/login/mfa", json={"session_token": st3, "totp_code": code}
        )
        assert replay.status_code == 401
