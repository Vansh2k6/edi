"""FL v1.2 Phase D backend gates: shared features, consent, IDOR, audit.

D5 (backend half): fl.vault_node.left audit rows are written by the
disconnect/leave helper and the audit chain verifies. The frontend sends
left notifications via the provider; the leave audit function here is the
server-side writer the ws-node disconnect path would call with counts.
"""

from __future__ import annotations

import json

from app.core import config
from app.services.risk import feature_vector, score_from_features, score_rule
from tests.conftest import full_onboard
from tests.test_risk import _upload


def _auth(ctx: dict) -> dict:
    return {"Authorization": f"Bearer {ctx['access_token']}"}


def _consent(client, ctx, profile="bank"):
    r = client.post("/api/v1/fl/vault-consent", headers=_auth(ctx), json={"profile": profile})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["consent"] is True
    return r


# ------------------------------------------------------- shared features


def test_feature_vector_matches_rule_score_within_1e_6():
    cases = [
        dict(
            category="Identity",
            active_shares=0,
            age_days=0.0,
            mismatch_flag=False,
            has_long_expiry_share=False,
        ),
        dict(
            category="Medical",
            active_shares=1,
            age_days=300.0,
            mismatch_flag=True,
            has_long_expiry_share=True,
        ),
        dict(
            category="Financial",
            active_shares=3,
            age_days=5000.0,
            mismatch_flag=False,
            has_long_expiry_share=False,
        ),
        dict(
            category="Location",
            active_shares=9,
            age_days=45.0,
            mismatch_flag=True,
            has_long_expiry_share=True,
        ),
        dict(
            category="Communication",
            active_shares=2,
            age_days=90.0,
            mismatch_flag=False,
            has_long_expiry_share=True,
        ),
        dict(
            category="Other",
            active_shares=5,
            age_days=9999.0,
            mismatch_flag=False,
            has_long_expiry_share=False,
        ),
        dict(
            category="Identity",
            active_shares=4,
            age_days=364.0,
            mismatch_flag=False,
            has_long_expiry_share=False,
            retention_days=365,
        ),
    ]
    for case in cases:
        x = feature_vector(**case)
        assert len(x) == 5
        assert x[1] == min(case["active_shares"], 5) / 5
        assert 0.0 <= x[2] <= 1.5
        stored = score_rule(**case)["rule_score"]
        recomputed = score_from_features(x)
        assert abs(stored - recomputed) <= 1e-6, (case, stored, recomputed)


# --------------------------------------------------------------- consent


def test_vault_rows_requires_consent_403(client):
    ctx = full_onboard(client, "vault-noconsent@example.com")
    d = _upload(client, ctx, user_category="Medical", auto_category="Medical")
    r = client.get("/api/v1/fl/vault-rows", headers=_auth(ctx))
    assert r.status_code == 403, r.text
    assert r.json()["error"]["code"] == "FORBIDDEN"
    _consent(client, ctx)
    r = client.get("/api/v1/fl/vault-rows", headers=_auth(ctx))
    assert r.status_code == 200, r.text
    assert r.json()["data"]["count"] == 1
    assert r.json()["data"]["rows"][0]["data_id"] == d


def test_vault_consent_rejects_bad_profile(client):
    ctx = full_onboard(client, "vault-badprofile@example.com")
    r = client.post("/api/v1/fl/vault-consent", headers=_auth(ctx), json={"profile": "evil"})
    assert r.status_code == 400, r.text


def test_vault_rows_requires_auth(client):
    assert client.get("/api/v1/fl/vault-rows").status_code == 401
    assert client.post("/api/v1/fl/vault-consent", json={"profile": "bank"}).status_code == 401


def test_vault_rows_owner_scoped_idor(client):
    ctx_a = full_onboard(client, "vault-a@example.com")
    ctx_b = full_onboard(client, "vault-b@example.com")
    da = _upload(client, ctx_a, user_category="Identity", auto_category="Identity")
    db = _upload(client, ctx_b, user_category="Medical", auto_category="Medical")
    _consent(client, ctx_a)
    _consent(client, ctx_b, profile="hospital")

    rows_a = client.get("/api/v1/fl/vault-rows", headers=_auth(ctx_a)).json()["data"]["rows"]
    ids_a = {row["data_id"] for row in rows_a}
    assert ids_a == {da}
    assert db not in ids_a

    rows_b = client.get("/api/v1/fl/vault-rows", headers=_auth(ctx_b)).json()["data"]["rows"]
    ids_b = {row["data_id"] for row in rows_b}
    assert ids_b == {db}
    assert da not in ids_b

    # Exactly {data_id, x} per row, x has 5 numbers, nothing else leaks.
    for row in rows_a + rows_b:
        assert set(row.keys()) == {"data_id", "x"}
        assert len(row["x"]) == 5
        assert all(isinstance(v, float) for v in row["x"])
    blob = json.dumps(rows_a + rows_b)
    for banned in ("Identity", "Medical", "filename", "checksum", "size_bytes", "wrapped"):
        assert banned not in blob, banned


def test_vault_rows_rate_limit_429(client):
    ctx = full_onboard(client, "vault-rate@example.com")
    _upload(client, ctx)
    _consent(client, ctx)
    codes = []
    for _ in range(32):
        r = client.get("/api/v1/fl/vault-rows", headers=_auth(ctx))
        codes.append(r.status_code)
    assert 200 in codes
    assert 429 in codes, codes
    first_429 = codes.index(429)
    assert first_429 >= 30


def test_vault_rows_max_500(client, container):
    ctx = full_onboard(client, "vault-many@example.com")
    owner = container.users.get_user_by_email(ctx["email"])["user_id"]
    for i in range(505):
        container.files.create(
            data_id=f"dat_{i:016x}",
            owner_id=owner,
            category="Communication",
            auto_category="Communication",
            mismatch_flag=False,
            confidence=0.9,
            size_bytes=10,
            status="active",
            uploaded_at="2026-12-01T00:00:00Z",
        )
    _consent(client, ctx)
    r = client.get("/api/v1/fl/vault-rows", headers=_auth(ctx))
    assert r.status_code == 200, r.text
    assert r.json()["data"]["count"] == 500


# ------------------------------------------------------------------ audit


def test_consent_audit_row_written_and_chain_valid(client, container):
    ctx = full_onboard(client, "vault-audit@example.com")
    _upload(client, ctx)
    _consent(client, ctx, profile="gov")
    subject_ref = container.audit.get_subject_ref(
        container.users.get_user_by_email(ctx["email"])["user_id"]
    )
    rows = container.audit.list_events(subject_ref=subject_ref, action="fl.vault_node.consent")
    assert len(rows) == 1, rows
    payload = json.loads(rows[0]["payload"])
    assert payload["profile"] == "gov"
    assert "at" in payload
    # No codes, weights or rows in the audit payload.
    for banned in ("code", "w", "x", "rows"):
        assert banned not in payload, payload
    res = container.audit.verify_chain(config.AUDIT_HMAC_KEY)
    assert res["chain_valid"], res


def test_vault_node_left_audit_written(client, container):
    from app.api.v1.fl import _vault_node_left

    ctx = full_onboard(client, "vault-left@example.com")
    uid = container.users.get_user_by_email(ctx["email"])["user_id"]
    _vault_node_left(uid, {"rounds": 3, "files_seen": 7, "reason": "closed"})
    subject_ref = container.audit.get_subject_ref(
        container.users.get_user_by_email(ctx["email"])["user_id"]
    )
    rows = container.audit.list_events(subject_ref=subject_ref, action="fl.vault_node.left")
    assert len(rows) == 1
    payload = json.loads(rows[0]["payload"])
    assert payload == {"rounds": 3, "files_seen": 7, "reason": "closed"}
    res = container.audit.verify_chain(config.AUDIT_HMAC_KEY)
    assert res["chain_valid"], res


def test_vault_row_features_match_risk_assessment(client):
    """vault-rows x equals assess_file_record features for the same file."""
    ctx = full_onboard(client, "vault-features@example.com")
    d = _upload(client, ctx, user_category="Financial", auto_category="Identity")
    _consent(client, ctx)
    rows = client.get("/api/v1/fl/vault-rows", headers=_auth(ctx)).json()["data"]["rows"]
    row = rows[0]
    assert row["data_id"] == d
    # Financial mismatch (user Financial vs auto Identity) -> x[3] = 1.
    assert row["x"][3] == 1.0
    assert row["x"][0] == 0.85
    detail = client.get(f"/api/v1/risk/scores/{d}", headers=_auth(ctx)).json()["data"]
    assert abs(score_from_features(row["x"]) - detail["rule_score"]) <= 1e-6
