from concurrent.futures import ThreadPoolExecutor

from tests.conftest import full_onboard


def test_registration_sends_email_without_exposing_otp(client):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "mail-check@example.com",
            "password": "long-test-password",
            "name": "Mail Test",
        },
    )
    assert response.status_code == 201
    assert "dev_otp" not in response.json()["data"]
    from app.services.mail import outbox

    assert outbox[-1]["To"] == "mail-check@example.com"
    assert "verification" in outbox[-1]["Subject"].lower()


def test_backup_code_consumption_is_atomic(container):
    user = container.users.create_user(email="atomic@example.com", backup_code_hashes=["hash"])
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(
            pool.map(
                lambda _: container.users.consume_backup_code(user["user_id"], "hash"), range(8)
            )
        )
    assert results.count(True) == 1


def test_reset_requires_backup_code_and_revokes_old_session(client):
    from tests.conftest import otp_from_outbox

    ctx = full_onboard(client, "reset-final@example.com")
    headers = {"Authorization": f"Bearer {ctx['access_token']}"}
    requested = client.post("/api/v1/auth/password/forgot", json={"email": ctx["email"]})
    assert "dev_otp" not in requested.json()["data"]
    otp = otp_from_outbox(ctx["email"])
    body = {"email": ctx["email"], "otp_code": otp, "new_password": "replacement-password-2026"}
    assert client.post("/api/v1/auth/password/reset", json=body).status_code == 401
    body["backup_code"] = ctx["backup_codes_left"][0]
    assert client.post("/api/v1/auth/password/reset", json=body).status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    assert client.post("/api/v1/auth/refresh").status_code == 401
    assert client.post("/api/v1/auth/password/reset", json=body).status_code == 401


def test_change_password_revokes_access_and_pending_mfa(client):
    ctx = full_onboard(client, "change-final@example.com")
    pending = client.post(
        "/api/v1/auth/login", json={"email": ctx["email"], "password": ctx["password"]}
    ).json()["data"]["session_token"]
    headers = {"Authorization": f"Bearer {ctx['access_token']}"}
    response = client.post(
        "/api/v1/auth/password/change",
        headers=headers,
        json={
            "old_password": ctx["password"],
            "new_password": "new-signed-in-password",
        },
    )
    assert response.status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/login/mfa",
            json={
                "session_token": pending,
                "backup_code": ctx["backup_codes_left"][0],
            },
        ).status_code
        == 401
    )
