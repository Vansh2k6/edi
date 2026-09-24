"""Phase 3 backend tests: upload/download with checksum validation,
ownership scoping (I7), and the SEC-02 ciphertext-only wire assertion."""
from __future__ import annotations

import base64
import hashlib
import re
import secrets

from fastapi.testclient import TestClient

from tests.conftest import full_onboard

DATA_ID_RE = re.compile(r"^dat_[0-9a-f]{16}$")


def _auth(ctx: dict) -> dict:
    return {"Authorization": f"Bearer {ctx['access_token']}"}


def _upload_ciphertext(client: TestClient, ctx: dict, plaintext: bytes, data_id_hint: str = "dat_01"):
    """Mimic the browser pipeline: encrypt locally (here: random-key AES-like
    bytes), checksum the CIPHERTEXT, upload ciphertext + wrapped DEK."""
    dek = secrets.token_bytes(32)
    # Stand-in for AES-GCM output: deterministic xor stream (backend never
    # interprets ciphertext, so any opaque bytes exercise the same path).
    ct = bytes(b ^ dek[i % 32] for i, b in enumerate(plaintext))
    iv = secrets.token_bytes(12)
    wrapped = secrets.token_bytes(48)  # wrapped DEK blob (client-wrapped)
    checksum = hashlib.sha256(ct).hexdigest()
    r = client.post(
        "/api/v1/vault/upload",
        headers={**_auth(ctx), "X-Checksum-SHA256": checksum},
        files={"file": ("enc.bin", ct, "application/octet-stream")},
        data={
            # Browser pipeline mints data_id BEFORE encrypting so ciphertext,
            # wrapped-DEK, and filename AAD all bind to it (ADR-002/ADR-017).
            "data_id": data_id_hint if DATA_ID_RE.fullmatch(data_id_hint) else f"dat_{secrets.token_hex(8)}",
            "user_category": "Medical",
            "wrapped_dek_b64": base64.b64encode(wrapped).decode(),
            "iv_b64": base64.b64encode(iv).decode(),
            "filename_ct_b64": base64.b64encode(secrets.token_bytes(32)).decode(),
            "filename_iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
        },
    )
    return r, ct, checksum


def test_upload_requires_checksum(client: TestClient):
    ctx = full_onboard(client, "nocs@example.com")
    r = client.post(
        "/api/v1/vault/upload",
        headers=_auth(ctx),
        files={"file": ("enc.bin", b"xx", "application/octet-stream")},
        data={"data_id": f"dat_{secrets.token_hex(8)}", "user_category": "Medical",
              "wrapped_dek_b64": "QUJD", "iv_b64": "QUJD",
              "filename_ct_b64": "QUJD", "filename_iv_b64": "QUJD"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_upload_rejects_checksum_mismatch(client: TestClient):
    ctx = full_onboard(client, "mismatch@example.com")
    bad_sum = hashlib.sha256(b"not-the-content").hexdigest()
    r = client.post(
        "/api/v1/vault/upload",
        headers={**_auth(ctx), "X-Checksum-SHA256": bad_sum},
        files={"file": ("enc.bin", b"actual-bytes", "application/octet-stream")},
        data={"data_id": f"dat_{secrets.token_hex(8)}", "user_category": "Medical",
              "wrapped_dek_b64": "QUJD", "iv_b64": "QUJD",
              "filename_ct_b64": "QUJD", "filename_iv_b64": "QUJD"},
    )
    assert r.status_code == 400
    assert "Checksum" in r.json()["error"]["message"]


def test_upload_download_round_trip(client: TestClient):
    ctx = full_onboard(client, "roundtrip@example.com")
    original = secrets.token_bytes(2048)
    r, ct, checksum = _upload_ciphertext(client, ctx, original)
    assert r.status_code == 201, r.text
    data_id = r.json()["data"]["data_id"]

    # detail
    r = client.get(f"/api/v1/vault/files/{data_id}", headers=_auth(ctx))
    assert r.status_code == 200
    assert r.json()["data"]["checksum_sha256"] == checksum

    # download returns the exact ciphertext
    r = client.get(f"/api/v1/vault/files/{data_id}/download", headers=_auth(ctx))
    assert r.status_code == 200
    dl = r.json()["data"]
    assert base64.b64decode(dl["ciphertext_b64"]) == ct
    assert dl["checksum_sha256"] == checksum
    # H1 guard: the download envelope carries everything the client needs to
    # decrypt (ciphertext + wrapped DEK + IV + encrypted filename).
    assert {"wrapped_dek_b64", "iv_b64", "filename_ct_b64", "filename_iv_b64"} <= set(dl)


def test_upload_adopts_client_data_id(client: TestClient):
    """Regression (bug-hunt H1): the client binds file/DEK/filename AAD to its
    own minted data_id BEFORE upload, so the server must adopt that id as the
    canonical record key. A server-minted replacement makes every later
    unwrap/decrypt fail GCM authentication for that file."""
    ctx = full_onboard(client, "adopt@example.com")
    data_id = f"dat_{secrets.token_hex(8)}"
    r, ct, checksum = _upload_ciphertext(client, ctx, b"adopted id", data_id)
    assert r.status_code == 201, r.text
    assert r.json()["data"]["data_id"] == data_id

    listing = client.get("/api/v1/vault/files", headers=_auth(ctx)).json()["data"]
    assert [f["data_id"] for f in listing["files"]] == [data_id]

    r = client.get(f"/api/v1/vault/files/{data_id}", headers=_auth(ctx))
    assert r.status_code == 200
    assert r.json()["data"]["checksum_sha256"] == checksum

    r = client.get(f"/api/v1/vault/files/{data_id}/download", headers=_auth(ctx))
    assert r.status_code == 200
    assert base64.b64decode(r.json()["data"]["ciphertext_b64"]) == ct


def test_upload_rejects_malformed_data_id(client: TestClient):
    """The client-minted id is untrusted input: validate shape before use."""
    ctx = full_onboard(client, "badid@example.com")
    ct = b"x"
    checksum = hashlib.sha256(ct).hexdigest()
    for bad in ["srv_123", "dat_ZZZZ", "dat_" + "g" * 16, f"dat_{secrets.token_hex(8)}extra"]:
        r = client.post(
            "/api/v1/vault/upload",
            headers={**_auth(ctx), "X-Checksum-SHA256": checksum},
            files={"file": ("enc.bin", ct, "application/octet-stream")},
            data={
                "data_id": bad,
                "user_category": "Medical",
                "wrapped_dek_b64": "QUJD",
                "iv_b64": "QUJD",
                "filename_ct_b64": "QUJD",
                "filename_iv_b64": "QUJD",
            },
        )
        assert r.status_code == 400, (bad, r.text)
        assert r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_upload_rejects_duplicate_data_id(client: TestClient):
    """data_id is the primary key: collisions must 409, not overwrite."""
    ctx = full_onboard(client, "dupid@example.com")
    data_id = f"dat_{secrets.token_hex(8)}"
    r, _, _ = _upload_ciphertext(client, ctx, b"first", data_id)
    assert r.status_code == 201
    r, _, _ = _upload_ciphertext(client, ctx, b"second", data_id)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "ALREADY_EXISTS"


def test_ownership_404_for_other_users(client: TestClient):
    """I7 + IDOR harness: user B gets 404 (not 403) for user A's file."""
    ctx_a = full_onboard(client, "owner@example.com")
    ctx_b = full_onboard(client, "other@example.com")
    _, _, _ = _upload_ciphertext(client, ctx_a, b"secret doc")
    listing = client.get("/api/v1/vault/files", headers=_auth(ctx_a)).json()["data"]
    assert listing["total"] == 1
    data_id = listing["files"][0]["data_id"]

    for path in (f"/api/v1/vault/files/{data_id}", f"/api/v1/vault/files/{data_id}/download"):
        r = client.get(path, headers=_auth(ctx_b))
        assert r.status_code == 404
        assert r.json()["error"]["code"] == "NOT_FOUND"

    r = client.delete(f"/api/v1/vault/files/{data_id}", headers=_auth(ctx_b))
    assert r.status_code == 404


def test_list_pagination_and_category_filter(client: TestClient):
    ctx = full_onboard(client, "pager@example.com")
    for i in range(3):
        _upload_ciphertext(client, ctx, secrets.token_bytes(64), f"dat_{i}")
    r = client.get("/api/v1/vault/files", headers=_auth(ctx), params={"page": 1, "limit": 2})
    data = r.json()["data"]
    assert data["total"] == 3
    assert len(data["files"]) == 2

    r = client.get("/api/v1/vault/files", headers=_auth(ctx), params={"category": "Identity"})
    assert r.json()["data"]["total"] == 0
    r = client.get("/api/v1/vault/files", headers=_auth(ctx), params={"category": "Medical"})
    assert r.json()["data"]["total"] == 3


def test_stats_and_categories(client: TestClient):
    ctx = full_onboard(client, "stats@example.com")
    _upload_ciphertext(client, ctx, b"x" * 100)
    r = client.get("/api/v1/vault/stats", headers=_auth(ctx))
    data = r.json()["data"]
    assert data["total_files"] == 1
    assert data["by_category"]["Medical"] == 1

    r = client.get("/api/v1/vault/categories", headers=_auth(ctx))
    names = [c["name"] for c in r.json()["data"]["categories"]]
    assert names == ["Identity", "Financial", "Medical", "Location", "Communication"]


def test_classification_override_sets_mismatch(client: TestClient):
    ctx = full_onboard(client, "classify@example.com")
    r, _, _ = _upload_ciphertext(client, ctx, b"doc")  # uploaded as Medical
    data_id = r.json()["data"]["data_id"]
    r = client.patch(
        f"/api/v1/vault/files/{data_id}/classification",
        headers=_auth(ctx),
        json={"user_category": "Identity"},
    )
    assert r.status_code == 200
    assert r.json()["data"]["mismatch_flag"] is True


def test_vault_keys_roundtrip(client: TestClient):
    """Client-registered wrapped-KEK blobs come back verbatim at unlock time.
    The server stores and serves opaque bytes — never plaintext keys (I1/I2)."""
    ctx = full_onboard(client, "keyblob@example.com")
    r = client.get("/api/v1/vault/keys", headers=_auth(ctx))
    assert r.status_code == 200
    data = r.json()["data"]
    assert {"wrapped_kek_b64", "salt_b64", "kdf_params"} <= set(data)
    assert data["kdf_params"]["m"] == 65536
    assert r.headers["content-type"].startswith("application/json")


def test_sec02_wire_is_ciphertext_only(client: TestClient):
    """SEC-02 (backend half): the plaintext never appears in any stored or
    served byte sequence. We scan every blob and every API payload."""
    ctx = full_onboard(client, "wire@example.com")
    secret = b"MUST-NOT-LEAK-plaintext-marker-9f2a"
    _upload_ciphertext(client, ctx, secret)
    data_id = client.get("/api/v1/vault/files", headers=_auth(ctx)).json()["data"]["files"][0]["data_id"]

    # 1. blob store holds no plaintext
    from app.store.container import blobs
    for obj in blobs._d.values():  # direct scan of the memory store
        assert secret not in obj

    # 2. download payload contains no plaintext
    r = client.get(f"/api/v1/vault/files/{data_id}/download", headers=_auth(ctx))
    raw = r.text.encode()
    assert secret not in raw
    # 3. and no list/metadata payload leaks the filename-derived marker
    r = client.get("/api/v1/vault/files", headers=_auth(ctx))
    assert secret not in r.text.encode()
