"""Phase 4 backend tests: link-based, item-level sharing (handbook §15).

What these pin down:
- The Share Key itself never reaches the backend (I1/I2): only its SHA-256
  hash and DEKs re-wrapped under it cross the wire.
- Owner routes scope by token subject; non-owned ids are 404, never 403 (I7).
- Invalid, expired, revoked, proof-mismatched and deleted-file links all
  return one indistinguishable 404 body (SEC-08). Expiry is enforced in the
  read, not by a cron job.
"""
from __future__ import annotations

import base64
import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from tests.conftest import full_onboard

SHARE_ID_RE = re.compile(r"^shr_[0-9a-f]{16}$")

LINK_UNAVAILABLE = {
    "status": "error",
    "data": None,
    "error": {"code": "NOT_FOUND", "message": "Link unavailable"},
}


def _auth(ctx: dict) -> dict:
    return {"Authorization": f"Bearer {ctx['access_token']}"}


def _upload(client: TestClient, ctx: dict, plaintext: bytes) -> tuple[str, bytes, str]:
    """Upload opaque ciphertext the way the browser does; returns id + ct."""
    dek = secrets.token_bytes(32)
    ct = bytes(b ^ dek[i % 32] for i, b in enumerate(plaintext))
    checksum = hashlib.sha256(ct).hexdigest()
    data_id = f"dat_{secrets.token_hex(8)}"
    r = client.post(
        "/api/v1/vault/upload",
        headers={**_auth(ctx), "X-Checksum-SHA256": checksum},
        files={"file": ("enc.bin", ct, "application/octet-stream")},
        data={
            "data_id": data_id,
            "user_category": "Medical",
            "wrapped_dek_b64": base64.b64encode(secrets.token_bytes(48)).decode(),
            "iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
            "filename_ct_b64": base64.b64encode(secrets.token_bytes(32)).decode(),
            "filename_iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
        },
    )
    assert r.status_code == 201, r.text
    return data_id, ct, checksum


def _share_payload(data_ids: list[str], **overrides) -> tuple[dict, str]:
    """Build a create payload + the proof the recipient would present.

    `share_key_hash` is the SHA-256 hex of the (stand-in) Share Key; the API
    only ever sees that hash, never the key bytes.
    """
    share_key = secrets.token_bytes(32)
    proof_hex = hashlib.sha256(share_key).hexdigest()
    payload = {
        "share_id": f"shr_{secrets.token_hex(8)}",
        "data_ids": data_ids,
        "expires_in_hours": 24,
        "permission_type": "read",
        "share_key_hash": proof_hex,
        "items": [
            {
                "data_id": d,
                # 12-byte IV + wrapped DEK + 16-byte tag = plausible at-rest blob.
                "rewrapped_dek_b64": base64.b64encode(secrets.token_bytes(60)).decode(),
            }
            for d in data_ids
        ],
    }
    payload.update(overrides)
    return payload, proof_hex


def _create(client: TestClient, ctx: dict, data_ids: list[str], **overrides):
    payload, proof = _share_payload(data_ids, **overrides)
    r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
    return r, payload, proof


def test_create_list_detail_revoke_roundtrip(client: TestClient):
    ctx = full_onboard(client, "sharer@example.com")
    d1, ct1, checksum1 = _upload(client, ctx, b"first shared file")
    d2, _, _ = _upload(client, ctx, b"second shared file")

    r, payload, proof = _create(client, ctx, [d1, d2])
    assert r.status_code == 201, r.text
    share = r.json()["data"]
    assert share["share_id"] == payload["share_id"]
    assert SHARE_ID_RE.fullmatch(share["share_id"])
    assert share["permission_type"] == "read"
    assert share["status"] == "active"
    assert share["item_count"] == 2
    assert share["access_count"] == 0
    assert share["revoked_at"] is None
    # I1/I2: the response must never echo the key hash or the key.
    assert "share_key_hash" not in r.text and payload["share_key_hash"] not in r.text

    r = client.get("/api/v1/shares", headers=_auth(ctx))
    listing = r.json()["data"]
    assert listing["total"] == 1
    assert listing["shares"][0]["share_id"] == payload["share_id"]

    r = client.get(f"/api/v1/shares/{payload['share_id']}", headers=_auth(ctx))
    detail = r.json()["data"]
    assert {it["data_id"] for it in detail["items"]} == {d1, d2}
    assert "share_key_hash" not in r.text

    # Recipient metadata: encrypted names + re-wrapped DEKs, never content.
    r = client.get(
        f"/api/v1/shares/{payload['share_id']}/access",
        headers={"X-Share-Proof": proof},
    )
    assert r.status_code == 200, r.text
    access = r.json()["data"]
    assert access["share_id"] == payload["share_id"]
    assert {it["data_id"] for it in access["items"]} == {d1, d2}
    for item in access["items"]:
        assert {
            "filename_ct_b64",
            "filename_iv_b64",
            "rewrapped_dek_b64",
            "iv_b64",
            "size_bytes",
        } <= set(item)
        assert "checksum_sha256" not in item and "ciphertext_b64" not in item
    assert "owner_id" not in r.text and "share_key_hash" not in r.text

    # One-file download returns exact ciphertext; access_count increments.
    r = client.get(
        f"/api/v1/shares/{payload['share_id']}/download/{d1}",
        headers={"X-Share-Proof": proof},
    )
    assert r.status_code == 200, r.text
    dl = r.json()["data"]
    assert base64.b64decode(dl["ciphertext_b64"]) == ct1
    assert dl["checksum_sha256"] == checksum1
    assert dl["data_id"] == d1
    assert dl["expires_at"] == share["expires_at"]

    r = client.get(f"/api/v1/shares/{payload['share_id']}", headers=_auth(ctx))
    assert r.json()["data"]["access_count"] == 1

    # Revoke: immediate for the recipient, idempotent for the owner.
    r = client.delete(f"/api/v1/shares/{payload['share_id']}", headers=_auth(ctx))
    assert r.status_code == 200
    revoked_at = r.json()["data"]["revoked_at"]
    assert r.json()["data"]["revoked"] is True

    r = client.get(f"/api/v1/shares/{payload['share_id']}", headers=_auth(ctx))
    assert r.json()["data"]["status"] == "revoked"

    r = client.get(
        f"/api/v1/shares/{payload['share_id']}/access",
        headers={"X-Share-Proof": proof},
    )
    assert r.status_code == 404
    assert r.json() == LINK_UNAVAILABLE

    # Second revoke reuses the original timestamp rather than moving it.
    r = client.delete(f"/api/v1/shares/{payload['share_id']}", headers=_auth(ctx))
    assert r.status_code == 200
    assert r.json()["data"]["revoked_at"] == revoked_at


def test_duplicate_share_id_is_409(client: TestClient):
    ctx = full_onboard(client, "dup-share@example.com")
    d1, _, _ = _upload(client, ctx, b"dup")
    r, payload, _ = _create(client, ctx, [d1])
    assert r.status_code == 201

    r, _, _ = _create(client, ctx, [d1], share_id=payload["share_id"])
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "ALREADY_EXISTS"


def test_owner_routes_are_ownership_scoped(client: TestClient):
    """IDOR harness: another user gets 404 on every owner route (I7)."""
    ctx_a = full_onboard(client, "share-owner@example.com")
    ctx_b = full_onboard(client, "share-other@example.com")
    d1, _, _ = _upload(client, ctx_a, b"private")
    r, payload, _ = _create(client, ctx_a, [d1])
    assert r.status_code == 201
    sid = payload["share_id"]

    assert client.get("/api/v1/shares", headers=_auth(ctx_b)).json()["data"]["total"] == 0

    for method, path in (
        ("get", f"/api/v1/shares/{sid}"),
        ("delete", f"/api/v1/shares/{sid}"),
    ):
        r = getattr(client, method)(path, headers=_auth(ctx_b))
        assert r.status_code == 404, r.text
        assert r.json()["error"]["code"] == "NOT_FOUND"

    # B cannot mint a share over A's data_id either: same 404 as a bad id.
    r, _, _ = _create(client, ctx_b, [d1])
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "NOT_FOUND"

    # ...and A's share is untouched.
    r = client.get(f"/api/v1/shares/{sid}", headers=_auth(ctx_a))
    assert r.json()["data"]["status"] == "active"


def test_public_failures_share_one_indistinguishable_404(client: TestClient):
    """SEC-08: shape, existence, expiry, revocation and proof mismatch all
    read exactly the same to an unauthenticated caller."""
    ctx = full_onboard(client, "indistinguishable@example.com")
    d1, _, _ = _upload(client, ctx, b"hidden")
    r, payload, proof = _create(client, ctx, [d1])
    assert r.status_code == 201
    sid = payload["share_id"]

    bodies = []

    # 1. invalid share id shape
    r = client.get("/api/v1/shares/not-a-share/access", headers={"X-Share-Proof": proof})
    bodies.append((r.status_code, r.json()))

    # 2. well-formed but unknown id
    r = client.get(
        f"/api/v1/shares/shr_{secrets.token_hex(8)}/access",
        headers={"X-Share-Proof": proof},
    )
    bodies.append((r.status_code, r.json()))

    # 3. missing proof
    r = client.get(f"/api/v1/shares/{sid}/access")
    bodies.append((r.status_code, r.json()))

    # 4. wrong proof
    r = client.get(
        f"/api/v1/shares/{sid}/access",
        headers={"X-Share-Proof": hashlib.sha256(b"wrong-key").hexdigest()},
    )
    bodies.append((r.status_code, r.json()))

    # 5. valid share, wrong item on the download route
    r = client.get(
        f"/api/v1/shares/{sid}/download/dat_{secrets.token_hex(8)}",
        headers={"X-Share-Proof": proof},
    )
    bodies.append((r.status_code, r.json()))

    # 6. revoked
    assert client.delete(f"/api/v1/shares/{sid}", headers=_auth(ctx)).status_code == 200
    r = client.get(f"/api/v1/shares/{sid}/access", headers={"X-Share-Proof": proof})
    bodies.append((r.status_code, r.json()))

    for status, body in bodies:
        assert status == 404
        assert body == LINK_UNAVAILABLE, body


def test_expired_share_fails_on_next_read_without_cron(client: TestClient, container):
    """Expiry lives in the load query (§15.7): no background job required."""
    ctx = full_onboard(client, "expired@example.com")
    d1, _, _ = _upload(client, ctx, b"ticking")
    r, payload, proof = _create(client, ctx, [d1])
    sid = payload["share_id"]
    assert r.status_code == 201

    # Walk the clock past expiry by editing the in-memory row.
    past = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    container.shares._shares[sid]["expires_at"] = past

    for path in (f"/api/v1/shares/{sid}/access", f"/api/v1/shares/{sid}/download/{d1}"):
        r = client.get(path, headers={"X-Share-Proof": proof})
        assert r.status_code == 404, r.text
        assert r.json() == LINK_UNAVAILABLE
    # The owner still sees it, labelled expired.
    r = client.get(f"/api/v1/shares/{sid}", headers=_auth(ctx))
    assert r.json()["data"]["status"] == "expired"


def test_deleting_a_shared_file_breaks_the_link(client: TestClient):
    ctx = full_onboard(client, "deleted-link@example.com")
    d1, _, _ = _upload(client, ctx, b"soon gone")
    d2, _, _ = _upload(client, ctx, b"still here")
    r, payload, proof = _create(client, ctx, [d1, d2])
    sid = payload["share_id"]
    assert r.status_code == 201

    assert client.delete(f"/api/v1/vault/files/{d1}", headers=_auth(ctx)).status_code == 200

    for path in (f"/api/v1/shares/{sid}/access", f"/api/v1/shares/{sid}/download/{d1}"):
        r = client.get(path, headers={"X-Share-Proof": proof})
        assert r.status_code == 404, r.text
        assert r.json() == LINK_UNAVAILABLE


def test_create_rejects_bad_shapes(client: TestClient):
    ctx = full_onboard(client, "share-validation@example.com")
    d1, _, _ = _upload(client, ctx, b"valid")
    d2, _, _ = _upload(client, ctx, b"valid too")

    # items must cover exactly data_ids
    payload, _ = _share_payload([d1, d2])
    payload["items"] = payload["items"][:1]
    r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
    assert r.status_code == 400

    # duplicate data_ids
    payload, _ = _share_payload([d1, d1])
    r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
    assert r.status_code == 400

    # unsupported permission type
    payload, _ = _share_payload([d1], permission_type="write")
    r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
    assert r.status_code == 400

    # expiry outside 1..720 hours
    for hours in (0, 721):
        payload, _ = _share_payload([d1], expires_in_hours=hours)
        r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
        assert r.status_code == 400

    # implausible wrapped-DEK blob (too short to be iv+ct+tag)
    payload, _ = _share_payload([d1])
    payload["items"][0]["rewrapped_dek_b64"] = base64.b64encode(b"short").decode()
    r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
    assert r.status_code == 400

    # malformed client-minted share id
    payload, _ = _share_payload([d1], share_id="shr_ZZZZ")
    r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
    assert r.status_code == 400

    # unknown/foreign data id
    payload, _ = _share_payload([f"dat_{secrets.token_hex(8)}"])
    r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
    assert r.status_code == 404


def test_public_access_requires_no_auth_but_no_plaintext(client: TestClient):
    """The recipient page is unauthenticated by design; the key never leaves
    the fragment and the server can serve only ciphertext."""
    ctx = full_onboard(client, "public@example.com")
    secret = b"PLAINTEXT-MARKER-share-11af"
    d1, _, _ = _upload(client, ctx, secret)
    r, payload, proof = _create(client, ctx, [d1])
    sid = payload["share_id"]
    assert r.status_code == 201

    r = client.get(f"/api/v1/shares/{sid}/access", headers={"X-Share-Proof": proof})
    assert r.status_code == 200
    assert secret not in r.content

    r = client.get(
        f"/api/v1/shares/{sid}/download/{d1}",
        headers={"X-Share-Proof": proof},
    )
    assert r.status_code == 200
    assert secret not in r.content
    assert "share_key_hash" not in r.text


def test_owner_routes_require_full_auth(client: TestClient):
    """Unauthenticated callers get 401 on owner share endpoints."""
    payload, _ = _share_payload([f"dat_{secrets.token_hex(8)}"])
    assert client.post("/api/v1/shares", json=payload).status_code == 401
    assert client.get("/api/v1/shares").status_code == 401
    assert client.get(f"/api/v1/shares/{payload['share_id']}").status_code == 401
    assert client.delete(f"/api/v1/shares/{payload['share_id']}").status_code == 401


def test_share_logs_redact_bodies_and_proofs(client: TestClient, caplog):
    """SEC-03 / I8: share_key_hash, rewrapped DEKs and X-Share-Proof never hit logs."""
    ctx = full_onboard(client, "redaction-share@example.com")
    d1, _, _ = _upload(client, ctx, b"log check")
    payload, proof = _share_payload([d1])
    caplog.clear()
    with caplog.at_level("INFO"):
        r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
        assert r.status_code == 201
        r2 = client.get(
            f"/api/v1/shares/{payload['share_id']}/access",
            headers={"X-Share-Proof": proof},
        )
        assert r2.status_code == 200

    log_blob = "\n".join(rec.getMessage() for rec in caplog.records)
    assert payload["share_key_hash"] not in log_blob
    assert payload["items"][0]["rewrapped_dek_b64"] not in log_blob
    assert proof not in log_blob


def test_one_time_share_device_tracking_and_mode_toggle(client: TestClient):
    """One-time share locks after first download, records X-Device-Name,
    and can be toggled to unlimited (all-time) via PATCH /api/v1/shares/{id}."""
    ctx = full_onboard(client, "onetime@example.com")
    d1, _, _ = _upload(client, ctx, b"one-time secret payload")
    payload, proof = _share_payload([d1])
    payload["recipient_label"] = "Dr. Mehta"
    payload["access_mode"] = "one_time"

    r = client.post("/api/v1/shares", headers=_auth(ctx), json=payload)
    assert r.status_code == 201
    data = r.json()["data"]
    sid = data["share_id"]
    assert data["recipient_label"] == "Dr. Mehta"
    assert data["access_mode"] == "one_time"
    assert data["data_ids"] == [d1]
    assert data["status"] == "active"

    # First open from Simulated PC #2 succeeds and consumes the one-time link
    r = client.get(
        f"/api/v1/shares/{sid}/access",
        headers={"X-Share-Proof": proof, "X-Device-Name": "Clinic-PC-02"},
    )
    assert r.status_code == 200
    assert r.json()["data"]["access_mode"] == "one_time"
    assert r.json()["data"]["recipient_label"] == "Dr. Mehta"

    r = client.get(
        f"/api/v1/shares/{sid}/download/{d1}",
        headers={"X-Share-Proof": proof, "X-Device-Name": "Clinic-PC-02"},
    )
    assert r.status_code == 200

    # Second open is rejected with indistinguishable 404
    r = client.get(
        f"/api/v1/shares/{sid}/access",
        headers={"X-Share-Proof": proof, "X-Device-Name": "Other-Laptop"},
    )
    assert r.status_code == 404
    assert r.json() == LINK_UNAVAILABLE

    # Owner sees status=consumed and last_device=Clinic-PC-02
    listed = client.get("/api/v1/shares", headers=_auth(ctx)).json()["data"]["shares"]
    row = next(s for s in listed if s["share_id"] == sid)
    assert row["status"] == "consumed"
    assert row["last_device"] == "Clinic-PC-02"
    assert row["access_count"] == 1
    assert row["data_ids"] == [d1]

    # Owner switches the link to all-time (unlimited)
    r = client.patch(
        f"/api/v1/shares/{sid}",
        headers=_auth(ctx),
        json={"access_mode": "unlimited"},
    )
    assert r.status_code == 200
    assert r.json()["data"]["access_mode"] == "unlimited"
    assert r.json()["data"]["status"] == "active"

    # Now Other-Laptop can download repeatedly
    r = client.get(
        f"/api/v1/shares/{sid}/download/{d1}",
        headers={"X-Share-Proof": proof, "X-Device-Name": "Other-Laptop"},
    )
    assert r.status_code == 200
    row2 = client.get(f"/api/v1/shares/{sid}", headers=_auth(ctx)).json()["data"]
    assert row2["access_count"] == 2
    assert row2["last_device"] == "Other-Laptop"
