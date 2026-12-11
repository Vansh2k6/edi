"""Phase 5/Settings/Admin backend tests: hash-chained audit, alerts, settings, admin."""
from __future__ import annotations

import base64
import hashlib
import secrets

from fastapi.testclient import TestClient

from tests.conftest import full_onboard


def _auth(ctx: dict) -> dict:
    return {"Authorization": f"Bearer {ctx['access_token']}"}


def _upload(client: TestClient, ctx: dict) -> str:
    ct = secrets.token_bytes(64)
    checksum = hashlib.sha256(ct).hexdigest()
    data_id = f"dat_{secrets.token_hex(8)}"
    r = client.post(
        "/api/v1/vault/upload",
        headers={**_auth(ctx), "X-Checksum-SHA256": checksum},
        files={"file": ("enc.bin", ct, "application/octet-stream")},
        data={
            "data_id": data_id,
            "user_category": "Identity",
            "auto_category": "Identity",
            "wrapped_dek_b64": base64.b64encode(secrets.token_bytes(48)).decode(),
            "iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
            "filename_ct_b64": base64.b64encode(secrets.token_bytes(32)).decode(),
            "filename_iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
        },
    )
    assert r.status_code == 201, r.text
    return data_id


def test_audit_chain_tracks_actions_and_detects_tamper(client: TestClient, container):
    ctx = full_onboard(client, "audit-user@example.com")
    did = _upload(client, ctx)
    assert client.get(f"/api/v1/vault/files/{did}/download", headers=_auth(ctx)).status_code == 200

    trail = client.get("/api/v1/audit/trail", headers=_auth(ctx)).json()["data"]
    assert trail["chain_valid"] is True
    actions = [e["action"] for e in trail["entries"]]
    assert "vault.upload" in actions
    assert "vault.download" in actions
    assert all(e["hash_chain_valid"] for e in trail["entries"])

    # SEC-05: tamper a row -> chain integrity fails at exact sequence
    container.audit._events[0]["action"] = "tampered.action"
    after = client.get("/api/v1/audit/trail", headers=_auth(ctx)).json()["data"]
    assert after["chain_valid"] is False


def test_settings_profile_passphrase_backup_codes_and_erasure(client: TestClient):
    ctx = full_onboard(client, "settings@example.com")
    did = _upload(client, ctx)

    # Profile update
    r_me = client.patch(
        "/api/v1/auth/me",
        headers=_auth(ctx),
        json={"name": "Ada New", "mobile": "+919999999999"},
    )
    assert r_me.status_code == 200
    assert r_me.json()["data"]["name"] == "Ada New"

    # Passphrase change (opaque blobs)
    r_pw = client.post(
        "/api/v1/auth/passphrase/change",
        headers=_auth(ctx),
        json={
            "new_wrapped_kek_b64": base64.b64encode(secrets.token_bytes(48)).decode(),
            "new_kdf_params": {"m": 65536, "t": 3, "p": 1, "version": 1},
            "new_salt_b64": base64.b64encode(secrets.token_bytes(16)).decode(),
            "new_recovery_wrapped_b64": base64.b64encode(secrets.token_bytes(48)).decode(),
            "new_recovery_iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
        },
    )
    assert r_pw.status_code == 200

    # Regenerate backup codes
    r_codes = client.post(
        "/api/v1/auth/mfa/backup-codes/regenerate",
        headers=_auth(ctx),
        json={"password": ctx["password"]},
    )
    assert r_codes.status_code == 200
    assert len(r_codes.json()["data"]["backup_codes"]) == 10

    # Account erasure (crypto-shredding)
    r_erase = client.post(
        "/api/v1/auth/account/erase",
        headers=_auth(ctx),
        json={"password": ctx["password"], "confirm": "DELETE"},
    )
    assert r_erase.status_code == 200
    assert r_erase.json()["data"]["erased"] is True
    # Token is blacklisted & file is gone
    assert client.get(f"/api/v1/vault/files/{did}", headers=_auth(ctx)).status_code == 401


def test_admin_endpoints_and_alerts_flow(client: TestClient, container):
    ctx_user = full_onboard(client, "regular@example.com")
    ctx_admin = full_onboard(client, "admin@example.com")

    # Non-admin gets 403 on admin routes
    assert client.get("/api/v1/admin/stats", headers=_auth(ctx_user)).status_code == 403

    # Promote admin in store and re-login so JWT carries role='admin'
    u = container.users.get_user_by_email("admin@example.com")
    container.users.update_user(u["user_id"], role="admin")
    r_login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": ctx_admin["password"]},
    )
    sess = r_login.json()["data"]["session_token"]
    r_mfa = client.post(
        "/api/v1/auth/login/mfa",
        json={"session_token": sess, "backup_code": ctx_admin["backup_codes_left"][0]},
    )
    admin_tok = r_mfa.json()["data"]["access_token"]
    admin_h = {"Authorization": f"Bearer {admin_tok}"}

    stats = client.get("/api/v1/admin/stats", headers=admin_h).json()["data"]
    assert stats["total_users"] == 2
    assert stats["audit_chain_valid"] is True

    users_list = client.get("/api/v1/admin/users", headers=admin_h).json()["data"]["users"]
    assert len(users_list) == 2

    integrity = client.get("/api/v1/admin/audit/integrity", headers=admin_h).json()["data"]
    assert integrity["chain_valid"] is True

    csv_resp = client.get("/api/v1/admin/audit/export", headers=admin_h)
    assert csv_resp.status_code == 200
    assert "seq,audit_id,subject_ref" in csv_resp.text

    # Trigger an alert via repeated failed logins -> user & admin can see & update it
    from app.core.ratelimit import limiter

    for _ in range(10):
        limiter.reset()
        client.post(
            "/api/v1/auth/login",
            json={"email": "regular@example.com", "password": "wrong-password-xx"},
        )
    user_alerts = client.get("/api/v1/audit/alerts", headers=_auth(ctx_user)).json()["data"]["alerts"]
    assert len(user_alerts) >= 1
    aid = user_alerts[0]["alert_id"]
    assert (
        client.patch(
            f"/api/v1/audit/alerts/{aid}",
            headers=_auth(ctx_user),
            json={"status": "acknowledged"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/admin/alerts/{aid}",
            headers=admin_h,
            json={"status": "resolved", "resolution_note": "Verified with user"},
        ).status_code
        == 200
    )
