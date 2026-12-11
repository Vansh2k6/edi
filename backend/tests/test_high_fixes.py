"""Regression tests for the HIGH bug-hunt items:

H-BUG: an abandoned (email-unverified) registration must RESUME on
       re-register — fresh OTP, refreshed credentials — instead of 409.
B2:    unexpected server exceptions must return the standard
       {status, data, error} envelope (INTERNAL_ERROR), never a plain-text
       500; the Supabase engine must recycle pooled connections and the
       bridge retries transient dead-connection failures exactly once.
"""

from __future__ import annotations

import base64
import secrets

from fastapi.testclient import TestClient

from tests.conftest import otp_from_outbox, register_and_verify


class TestHighBugPendingRegistrationResume:
    def test_re_register_pending_email_reissues_otp(self, client: TestClient):
        body = {"email": "resume@example.com", "password": "first-password-11", "name": "R"}
        r1 = client.post("/api/v1/auth/register", json=body)
        assert r1.status_code == 201
        otp1 = otp_from_outbox(body["email"])

        # Abandon (never verify). Re-register with NEW credentials.
        body2 = {"email": "resume@example.com", "password": "second-password-22", "name": "R2"}
        r2 = client.post("/api/v1/auth/register", json=body2)
        assert r2.status_code == 201, r2.text
        otp2 = otp_from_outbox(body2["email"])

        # A genuinely fresh OTP was issued (10^6 space; identical value twice
        # would also be fine functionally, but assert the flow works).
        assert otp2
        assert (
            client.post(
                "/api/v1/auth/verify-otp", json={"email": "resume@example.com", "otp_code": otp2}
            ).status_code
            == 200
        )
        # Old OTP is dead (overwritten on resume).
        assert (
            client.post(
                "/api/v1/auth/verify-otp", json={"email": "resume@example.com", "otp_code": otp1}
            ).status_code
            == 401
        )

    def test_resumed_registration_uses_new_password(self, client: TestClient):
        email = "resume.pw@example.com"
        client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": "first-password-11", "name": "A"},
        )
        client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": "second-password-22", "name": "A"},
        )
        # Login password must be the LATEST one.
        assert (
            client.post(
                "/api/v1/auth/login", json={"email": email, "password": "first-password-11"}
            ).status_code
            == 401
        )
        assert (
            client.post(
                "/api/v1/auth/login", json={"email": email, "password": "second-password-22"}
            ).status_code
            == 200
        )

    def test_stale_lockout_cleared_on_resume(self, client: TestClient):
        from app.core.ratelimit import limiter
        from app.store import kv_defaults
        from app.store.container import kv

        email = "resume.lock@example.com"
        client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": "first-password-11", "name": "A"},
        )
        # Trip the OTP lockout (5 wrong attempts), then abandon.
        limiter.reset()
        for _ in range(5):
            client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": "000000"})
        assert kv.get(kv_defaults.lockout_key(email)) is not None

        client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": "second-password-22", "name": "A"},
        )
        assert kv.get(kv_defaults.lockout_key(email)) is None  # cleared
        assert kv.get(kv_defaults.otp_attempts_key(email)) is None

    def test_verified_email_still_409(self, client: TestClient):
        """Fully-verified accounts must NOT be registrable again."""
        ctx = register_and_verify(client, "verified@example.com")
        r = client.post(
            "/api/v1/auth/register",
            json={"email": ctx["email"], "password": "another-pass-33", "name": "V"},
        )
        assert r.status_code == 409
        assert r.json()["error"]["code"] == "ALREADY_EXISTS"

    def test_resume_works_end_to_end_through_full_onboarding(self, client: TestClient):
        """The whole point: the resumed account can complete onboarding."""
        email = "resume.e2e@example.com"
        client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": "first-password-11", "name": "A"},
        )
        # abandoned...
        r = client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": "second-password-22", "name": "A"},
        )
        otp = otp_from_outbox(email)
        r = client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": otp})
        assert r.status_code == 200
        onb = {"Authorization": f"Bearer {r.json()['data']['access_token']}"}
        wrapped = base64.b64encode(secrets.token_bytes(48)).decode()
        salt = base64.b64encode(secrets.token_bytes(16)).decode()
        assert (
            client.post(
                "/api/v1/auth/register-kek",
                headers=onb,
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
                headers=onb,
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
                headers=onb,
                json={"confirmed_at": "2026-09-29T00:00:00Z"},
            ).status_code
            == 200
        )
        # MFA enroll + verify
        r = client.post("/api/v1/auth/mfa/enroll", headers=onb)
        assert r.status_code == 200
        import pyotp

        secret = r.json()["data"]["secret"]
        r = client.post(
            "/api/v1/auth/mfa/verify", headers=onb, json={"totp_code": pyotp.TOTP(secret).now()}
        )
        assert r.status_code == 200
        # Full login with the resumed credentials.
        r = client.post(
            "/api/v1/auth/login", json={"email": email, "password": "second-password-22"}
        )
        assert r.status_code == 200


class TestOnboardingCompletionToken:
    def test_mfa_verify_issues_full_scope_token(self, client: TestClient):
        """Onboarding completion returns a full-scope token the client can
        use immediately (signup → dashboard without a re-login)."""
        import base64
        import secrets as pysecrets

        import pyotp

        ctx = register_and_verify(client, "onboard-complete@example.com")
        onb = {"Authorization": f"Bearer {ctx['onboarding_token']}"}
        wrapped = base64.b64encode(pysecrets.token_bytes(48)).decode()
        salt = base64.b64encode(pysecrets.token_bytes(16)).decode()
        assert (
            client.post(
                "/api/v1/auth/register-kek",
                headers=onb,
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
                headers=onb,
                json={
                    "wrapped_kek_b64": wrapped,
                    "iv_b64": base64.b64encode(pysecrets.token_bytes(12)).decode(),
                },
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/v1/auth/recovery/confirm",
                headers=onb,
                json={"confirmed_at": "2026-09-29T00:00:00Z"},
            ).status_code
            == 200
        )
        r = client.post("/api/v1/auth/mfa/enroll", headers=onb)
        assert r.status_code == 200
        secret = r.json()["data"]["secret"]
        r = client.post(
            "/api/v1/auth/mfa/verify", headers=onb, json={"totp_code": pyotp.TOTP(secret).now()}
        )
        assert r.status_code == 200
        data = r.json()["data"]
        assert "backup_codes" in data and data["backup_codes"]
        assert data.get("access_token"), "full-scope token must be returned"
        assert data.get("user_id")

        # The token must actually work on user routes (full scope, not onboarding).
        me = client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {data['access_token']}"}
        )
        assert me.status_code == 200
        assert me.json()["data"]["onboarding_complete"] is True

        # ...and it must NOT satisfy onboarding-scoped routes anymore.
        re_enroll = client.post(
            "/api/v1/auth/mfa/enroll", headers={"Authorization": f"Bearer {data['access_token']}"}
        )
        assert re_enroll.status_code == 403


class TestB2UnexpectedExceptionEnvelope:
    def test_unhandled_exception_returns_envelope_not_plaintext(self, client: TestClient):
        """A route that raises must still speak {status, data, error}."""
        app = client.app

        @app.get("/api/v1/__boom_test")
        def _boom():  # pragma: no cover - exercised via TestClient
            raise RuntimeError("synthetic failure for B2")

        # Use a dedicated client acting like a real HTTP client:
        # ServerErrorMiddleware sends the envelope AND re-raises internally,
        # so a default TestClient surfaces the exception instead of the body.
        from fastapi.testclient import TestClient as TC

        real = TC(app, raise_server_exceptions=False)
        r = real.get("/api/v1/__boom_test")
        assert r.status_code == 500
        body = r.json()
        assert body["status"] == "error"
        assert body["data"] is None
        assert body["error"]["code"] == "INTERNAL_ERROR"
        assert "synthetic" not in r.text.lower()  # no internal detail leaks
        # Cleanup the probe route.
        app.router.routes[:] = [
            rt for rt in app.router.routes if getattr(rt, "path", "") != "/api/v1/__boom_test"
        ]


class TestB2PoolResilience:
    def test_postgres_engine_kwargs_include_recycle_and_stmt_cache(self):
        from app.store.supabase.db import engine_kwargs_for

        kw = engine_kwargs_for("postgresql+asyncpg://x")
        assert kw["pool_recycle"] == 120
        assert kw["connect_args"]["statement_cache_size"] == 0

    def test_sqlite_kwargs_unchanged(self):
        from app.store.supabase.db import engine_kwargs_for

        kw = engine_kwargs_for("sqlite+aiosqlite://")
        assert "pool_recycle" not in kw  # StaticPool path untouched

    def test_bridge_retries_transient_connection_failure_once(self):
        from app.store.supabase.db import AsyncBridge

        calls = {"n": 0}

        def flaky_factory():
            async def flaky():
                calls["n"] += 1
                if calls["n"] == 1:
                    raise ConnectionAbortedError(1236, "The network connection was aborted")
                return "ok"

            return flaky()

        bridge = AsyncBridge()
        try:
            assert bridge.run_fn(flaky_factory) == "ok"
            assert calls["n"] == 2  # exactly one transparent retry
        finally:
            bridge._loop.call_soon_threadsafe(bridge._loop.stop)

    def test_bridge_does_not_retry_logical_errors(self):
        from app.store.supabase.db import AsyncBridge

        calls = {"n": 0}

        def broken_factory():
            async def broken():
                calls["n"] += 1
                raise ValueError("logic error")

            return broken()

        bridge = AsyncBridge()
        try:
            try:
                bridge.run_fn(broken_factory)
                raise AssertionError("should have raised")
            except ValueError:
                pass
            assert calls["n"] == 1  # no retry for non-transient errors
        finally:
            bridge._loop.call_soon_threadsafe(bridge._loop.stop)
