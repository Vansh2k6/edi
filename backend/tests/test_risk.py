"""Phase 6 privacy risk engine & endpoint tests (ARCHITECTURE §6.5, §19)."""
from __future__ import annotations

import base64
import hashlib
import secrets

from fastapi.testclient import TestClient

from app.services.risk import classify_risk, combine_dual_score, score_rule
from tests.conftest import full_onboard


def _auth(ctx: dict) -> dict:
    return {"Authorization": f"Bearer {ctx['access_token']}"}


def _upload(
    client: TestClient,
    ctx: dict,
    *,
    user_category: str = "Communication",
    auto_category: str = "Communication",
) -> str:
    ct = secrets.token_bytes(64)
    checksum = hashlib.sha256(ct).hexdigest()
    data_id = f"dat_{secrets.token_hex(8)}"
    r = client.post(
        "/api/v1/vault/upload",
        headers={**_auth(ctx), "X-Checksum-SHA256": checksum},
        files={"file": ("enc.bin", ct, "application/octet-stream")},
        data={
            "data_id": data_id,
            "user_category": user_category,
            "auto_category": auto_category,
            "wrapped_dek_b64": base64.b64encode(secrets.token_bytes(48)).decode(),
            "iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
            "filename_ct_b64": base64.b64encode(secrets.token_bytes(32)).decode(),
            "filename_iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
        },
    )
    assert r.status_code == 201, r.text
    return data_id


def test_rule_engine_boundaries_and_caps():
    assert classify_risk(29.9) == "low"
    assert classify_risk(30.0) == "medium"
    assert classify_risk(59.9) == "medium"
    assert classify_risk(60.0) == "high"
    assert classify_risk(79.9) == "high"
    assert classify_risk(80.0) == "critical"

    # Base Communication with no shares/age/mismatch -> 40 * 0.6 = 24.0 (low)
    low = score_rule(
        category="Communication",
        active_shares=0,
        age_days=0.0,
        mismatch_flag=False,
        has_long_expiry_share=False,
    )
    assert low["rule_score"] == 24.0
    assert low["risk_category"] == "low"

    # Age ratio caps at 1.5 -> 10 * 1.5 = 15 points max
    aged = score_rule(
        category="Location",
        active_shares=0,
        age_days=9000.0,
        mismatch_flag=False,
        has_long_expiry_share=False,
        retention_days=90,
    )
    assert aged["factors"]["age_ratio"] == 1.5
    assert aged["rule_score"] == 24.0 + 15.0  # 39.0

    # Score caps at 100.0 even when raw sum > 100
    maxed = score_rule(
        category="Identity",
        active_shares=6,
        age_days=5000.0,
        mismatch_flag=True,
        has_long_expiry_share=True,
    )
    assert maxed["factors"]["share_factor"] == 2.0
    assert maxed["rule_score"] == 100.0
    assert maxed["risk_category"] == "critical"

    # Dual-mode blend: 0.6 * rule + 0.4 * ml
    assert combine_dual_score(80.0, 50.0) == 68.0


def test_demo_risk_endpoints_return_fl_dual_mode_preview(client: TestClient):
    ctx = full_onboard(client, "risk-demo@example.com")

    r_sum = client.get("/api/v1/risk/summary", headers=_auth(ctx), params={"demo": True})
    assert r_sum.status_code == 200, r_sum.text
    summary = r_sum.json()["data"]
    assert summary["is_demo"] is True
    assert summary["scoring_mode"] == "dual_demo"
    assert summary["total_files"] == 6
    assert summary["model_info"]["version"] == "fl-demo-preview-v1"
    assert summary["high_risk_count"] >= 2

    r_scores = client.get("/api/v1/risk/scores", headers=_auth(ctx), params={"demo": True})
    assert r_scores.status_code == 200
    payload = r_scores.json()["data"]
    assert payload["is_demo"] is True
    assert payload["scoring_mode"] == "dual_demo"
    first = payload["assessments"][0]
    assert first["ml_score"] is not None
    expected = round(0.6 * first["rule_score"] + 0.4 * first["ml_score"], 1)
    assert first["risk_score"] == expected


def test_live_risk_tracks_shares_and_rescan_and_ownership(client: TestClient):
    ctx_a = full_onboard(client, "risk-a@example.com")
    ctx_b = full_onboard(client, "risk-b@example.com")

    # Empty vault has 0 real files
    empty = client.get("/api/v1/risk/summary", headers=_auth(ctx_a)).json()["data"]
    assert empty["total_files"] == 0
    assert empty["is_demo"] is False

    # Upload Identity (40.0) with no mismatch
    d1 = _upload(client, ctx_a, user_category="Identity", auto_category="Identity")
    detail = client.get(f"/api/v1/risk/scores/{d1}", headers=_auth(ctx_a)).json()["data"]
    assert detail["rule_score"] == 40.0
    assert detail["ml_score"] is None
    assert detail["scoring_mode"] == "rule_only"

    # Preview FL dual mode on real file
    preview = client.get(
        f"/api/v1/risk/scores/{d1}",
        headers=_auth(ctx_a),
        params={"include_ml_preview": True},
    ).json()["data"]
    assert preview["scoring_mode"] == "dual_demo"
    assert preview["ml_score"] is not None

    # Create a share -> active_shares=1 adds 0.5 * 15 = 7.5 points (47.5)
    share_key = secrets.token_bytes(32)
    share_id = f"shr_{secrets.token_hex(8)}"
    r_share = client.post(
        "/api/v1/shares",
        headers=_auth(ctx_a),
        json={
            "share_id": share_id,
            "data_ids": [d1],
            "expires_in_hours": 24,
            "permission_type": "read",
            "share_key_hash": hashlib.sha256(share_key).hexdigest(),
            "items": [
                {
                    "data_id": d1,
                    "rewrapped_dek_b64": base64.b64encode(secrets.token_bytes(60)).decode(),
                }
            ],
        },
    )
    assert r_share.status_code == 201
    after_share = client.get(f"/api/v1/risk/scores/{d1}", headers=_auth(ctx_a)).json()["data"]
    assert after_share["active_shares"] == 1
    assert after_share["rule_score"] == 47.5

    # Revoking drops score back to 40.0
    assert client.delete(f"/api/v1/shares/{share_id}", headers=_auth(ctx_a)).status_code == 200
    after_revoke = client.get(f"/api/v1/risk/scores/{d1}", headers=_auth(ctx_a)).json()["data"]
    assert after_revoke["active_shares"] == 0
    assert after_revoke["rule_score"] == 40.0

    # Rescan returns 202
    r_scan = client.post("/api/v1/risk/rescan", headers=_auth(ctx_a), json={"data_id": d1})
    assert r_scan.status_code == 202
    assert r_scan.json()["data"]["rescanned"] == 1

    # IDOR / auth checks (I7)
    assert client.get(f"/api/v1/risk/scores/{d1}", headers=_auth(ctx_b)).status_code == 404
    assert (
        client.post("/api/v1/risk/rescan", headers=_auth(ctx_b), json={"data_id": d1}).status_code
        == 404
    )
    assert client.get("/api/v1/risk/summary").status_code == 401
