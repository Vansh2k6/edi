"""Store-layer tests for the Supabase path.

The store implementations are dialect-portable SQL, so the full Protocol
contract (M3 TTL semantics, I7 ownership, H1 data_id adoption) is exercised
against a local SQLite :memory: engine through the same SupabaseBundle
wiring used in production. The Storage-backed blob store is tested with a
monkeypatched httpx transport (no network).
"""

from __future__ import annotations

import base64

import httpx
import pytest

from app.store.supabase.container import SupabaseBlobStore, SupabaseBundle
from app.store.supabase.stores import DATA_ID_RE


@pytest.fixture()
def bundle():
    return SupabaseBundle("sqlite+aiosqlite://")


class TestKvTtlContract:
    def test_set_get_roundtrip(self, bundle):
        bundle.kv.set("k1", "v1")
        assert bundle.kv.get("k1") == "v1"

    def test_lazy_expiry(self, bundle):
        bundle.kv.set("k2", "v2", ttl_s=3600)
        assert bundle.kv.get("k2") == "v2"
        # Force expiry by rewriting the row's expires_at into the past.
        bundle.run_sql(
            "UPDATE kv_entry SET expires_at = '2000-01-01T00:00:00+00:00' WHERE key = 'k2'"
        )
        assert bundle.kv.get("k2") is None

    def test_unset_overwrite_clears_expiry(self, bundle):
        bundle.kv.set("k3", "a", ttl_s=3600)
        bundle.kv.set("k3", "b")
        rows = bundle.run_sql("SELECT expires_at FROM kv_entry WHERE key = 'k3'")
        assert rows[0][0] is None  # overwrite without ttl_s clears expiry (M3)

    def test_incr_opens_window_on_first_hit(self, bundle):
        assert bundle.kv.incr("c1", ttl_s=600) == 1
        assert bundle.kv.incr("c1", ttl_s=600) == 2
        rows = bundle.run_sql("SELECT expires_at FROM kv_entry WHERE key = 'c1'")
        assert rows[0][0] is not None  # window opened once, kept across hits

    def test_expired_incr_starts_fresh(self, bundle):
        bundle.kv.incr("c2", ttl_s=600)
        bundle.run_sql(
            "UPDATE kv_entry SET expires_at = '2000-01-01T00:00:00+00:00' WHERE key = 'c2'"
        )
        assert bundle.kv.incr("c2", ttl_s=600) == 1  # lazy expiry reset the counter

    def test_pop_returns_and_removes(self, bundle):
        bundle.kv.set("k4", "v4")
        assert bundle.kv.pop("k4") == "v4"
        assert bundle.kv.pop("k4") is None


class TestUsers:
    def test_backup_code_is_consumed_once_under_concurrent_requests(self, bundle):
        from concurrent.futures import ThreadPoolExecutor

        user = bundle.users.create_user(
            email="one-use@example.com", name="One Use", backup_code_hashes=["one", "two"]
        )
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(
                pool.map(
                    lambda _: bundle.users.consume_backup_code(user["user_id"], "one"), range(8)
                )
            )
        assert results.count(True) == 1
        assert bundle.users.get_user(user["user_id"])["backup_code_hashes"] == ["two"]

    def test_create_and_get_by_email_case_insensitive(self, bundle):
        u = bundle.users.create_user(
            email="Alice@Example.com",
            name="Alice",
            password_hash="h",
            identity_status="pending",
            mfa_status="none",
            created_at="2026-09-28T00:00:00+00:00",
        )
        assert u["user_id"].startswith("usr_")
        got = bundle.users.get_user_by_email("alice@example.com")
        assert got is not None and got["user_id"] == u["user_id"]
        # copy-on-read: mutating the returned dict must not affect the store
        got["name"] = "Mallory"
        assert bundle.users.get_user(u["user_id"])["name"] == "Alice"

    def test_update_user_fields(self, bundle):
        u = bundle.users.create_user(email="bob@example.com", name="Bob")
        bundle.users.update_user(u["user_id"], mfa_status="active", email_verified=True)
        fresh = bundle.users.get_user(u["user_id"])
        assert fresh["mfa_status"] == "active"
        assert fresh["email_verified"] == 1

    def test_backup_code_hashes_survive_as_list(self, bundle):
        u = bundle.users.create_user(
            email="carol@example.com", name="C", backup_code_hashes=["aa", "bb"]
        )
        assert bundle.users.get_user(u["user_id"])["backup_code_hashes"] == ["aa", "bb"]
        bundle.users.update_user(u["user_id"], backup_code_hashes=["cc"])
        assert bundle.users.get_user(u["user_id"])["backup_code_hashes"] == ["cc"]


class TestKeys:
    def test_kek_and_recovery_roundtrip(self, bundle):
        uid = bundle.users.create_user(email="dave@example.com", name="D")["user_id"]
        bundle.keys.set_kek_blob(uid, "WRAPPED", {"m": 65536, "t": 3, "p": 1}, "SALT")
        blob = bundle.keys.get_kek_blob(uid)
        assert blob == {
            "wrapped_kek_b64": "WRAPPED",
            "kdf_params": {"m": 65536, "t": 3, "p": 1},
            "salt_b64": "SALT",
        }
        bundle.keys.set_recovery_blob(uid, "RECB64", "IVB64")
        assert bundle.keys.get_recovery_blob(uid)["wrapped_kek_b64"] == "RECB64"
        assert bundle.keys.get_recovery_confirmed_at(uid) is None
        bundle.keys.set_recovery_confirmed(uid, "2026-09-28T00:00:00+00:00")
        assert bundle.keys.get_recovery_confirmed_at(uid) == "2026-09-28T00:00:00+00:00"

    def test_rewrap_overwrites(self, bundle):
        uid = bundle.users.create_user(email="erin@example.com", name="E")["user_id"]
        bundle.keys.set_kek_blob(uid, "OLD", {}, "")
        bundle.keys.set_kek_blob(uid, "NEW", {"m": 1}, "S2")
        assert bundle.keys.get_kek_blob(uid)["wrapped_kek_b64"] == "NEW"


class TestFiles:
    def _uid(self, bundle, email):
        return bundle.users.create_user(email=email, name="X")["user_id"]

    def test_create_adopts_client_data_id_and_validates_shape(self, bundle):
        owner = self._uid(bundle, "f1@example.com")
        rec = bundle.files.create(
            owner_id=owner,
            data_id="dat_0123456789abcdef",
            object_key=f"{owner}/dat_0123456789abcdef",
            category="Identity",
        )
        assert rec["data_id"] == "dat_0123456789abcdef"
        with pytest.raises(ValueError, match="malformed"):
            bundle.files.create(
                owner_id=owner,
                data_id="DAT_BAD",
                object_key=f"{owner}/x",
                category="Identity",
            )

    def test_duplicate_data_id_raises_valueerror(self, bundle):
        owner = self._uid(bundle, "f2@example.com")
        bundle.files.create(
            owner_id=owner,
            data_id="dat_fedcba9876543210",
            object_key=f"{owner}/d",
            category="Financial",
        )
        with pytest.raises(ValueError, match="duplicate"):
            bundle.files.create(
                owner_id=owner,
                data_id="dat_fedcba9876543210",
                object_key=f"{owner}/d",
                category="Financial",
            )

    def test_ownership_scoping_i7(self, bundle):
        a = self._uid(bundle, "f3@example.com")
        b = self._uid(bundle, "f4@example.com")
        bundle.files.create(
            owner_id=a, data_id="dat_aaaaaaaaaaaaaaaa", object_key=f"{a}/a", category="Medical"
        )
        assert bundle.files.get_owned("dat_aaaaaaaaaaaaaaaa", b) is None
        assert bundle.files.get_owned("dat_aaaaaaaaaaaaaaaa", a) is not None

    def test_list_filter_sort_and_update(self, bundle):
        owner = self._uid(bundle, "f5@example.com")
        for i, (cat, size) in enumerate([("Identity", 10), ("Financial", 30), ("Identity", 20)]):
            bundle.files.create(
                owner_id=owner,
                data_id=f"dat_{i:016x}",
                object_key=f"{owner}/dat_{i:016x}",
                category=cat,
                size_bytes=size,
                uploaded_at=f"2026-09-2{i + 1}T00:00:00+00:00",
            )
        identity = bundle.files.list_owned(owner, category="Identity")
        assert {r["size_bytes"] for r in identity} == {10, 20}
        newest_first = bundle.files.list_owned(owner)
        assert newest_first[0]["uploaded_at"] == "2026-09-23T00:00:00+00:00"
        bundle.files.update(newest_first[0]["data_id"], status="archived")
        assert bundle.files.list_owned(owner, status="archived")[0]["status"] == "archived"

    def test_data_id_regex_shape(self):
        assert DATA_ID_RE.fullmatch("dat_0123456789abcdef")
        assert not DATA_ID_RE.fullmatch("dat_0123456789ABCDEF")
        assert not DATA_ID_RE.fullmatch("dat_0123456789abcde")


class TestBlobStoreTransport:
    """SupabaseBlobStore speaks Storage REST; transport is injected (no network)."""

    @staticmethod
    def _store(handler):
        factory = lambda **kw: httpx.Client(  # noqa: E731
            transport=httpx.MockTransport(handler), timeout=kw.get("timeout", 5)
        )
        return SupabaseBlobStore(
            "https://proj.supabase.co", "svc-key", "vault-blobs", client_factory=factory
        )

    def test_put_uses_service_role_headers_and_bucket_path(self):
        seen = {}

        def handler(request: httpx.Request) -> httpx.Response:
            seen["url"] = str(request.url)
            seen["auth"] = request.headers["Authorization"]
            seen["upsert"] = request.headers.get("x-upsert")
            return httpx.Response(200, request=request)

        s = self._store(handler)
        s.put("usr_1/dat_abc", b"\x00\x01ciphertext")
        assert seen["url"].endswith("/storage/v1/object/vault-blobs/usr_1/dat_abc")
        assert seen["auth"] == "Bearer svc-key"
        assert seen["upsert"] == "true"

    def test_get_returns_none_on_missing_key(self):
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(404, request=request)

        s = self._store(handler)
        assert s.get("missing") is None

    def test_get_returns_bytes(self):
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=b"blob-bytes", request=request)

        s = self._store(handler)
        assert s.get("k") == b"blob-bytes"

    def test_delete_true_on_success_false_on_missing(self):
        calls = []

        def handler(request: httpx.Request) -> httpx.Response:
            calls.append(str(request.url))
            status = 200 if len(calls) == 1 else 400  # Storage: 400 for missing key
            return httpx.Response(status, request=request)

        s = self._store(handler)
        assert s.delete("k") is True
        assert s.delete("k") is False  # missing key is not an error for delete

    def test_exists_heads_object(self):
        def handler(request: httpx.Request) -> httpx.Response:
            assert request.method == "HEAD"
            return httpx.Response(200, request=request)

        s = self._store(handler)
        assert s.exists("k") is True

    def test_put_409_retries_via_put(self):
        methods = []

        def handler(request: httpx.Request) -> httpx.Response:
            methods.append(request.method)
            return httpx.Response(409 if request.method == "POST" else 200, request=request)

        s = self._store(handler)
        s.put("k", b"x")
        assert methods == ["POST", "PUT"]

    def test_base64_blob_roundtrip_contract(self):
        raw = b"\x9f" * 48
        b64 = base64.b64encode(raw).decode()
        assert base64.b64decode(b64) == raw


class TestShares:
    """SupabaseShareStore Parity: owner scoping, in-query expiry/revocation, proof."""

    def _uid(self, bundle, email):
        return bundle.users.create_user(email=email, name="S")["user_id"]

    def test_share_lifecycle_and_proof_check(self, bundle):
        owner = self._uid(bundle, "s1@example.com")
        other = self._uid(bundle, "s2@example.com")
        proof = "a" * 64

        created = bundle.shares.create(
            share_id="shr_0123456789abcdef",
            owner_id=owner,
            share_key_hash=proof,
            permission_type="read",
            expires_at="2099-01-01T00:00:00+00:00",
            items=[{"data_id": "dat_0123456789abcdef", "rewrapped_dek_b64": "AAAA"}],
            created_at="2026-12-01T00:00:00+00:00",
        )
        assert created["item_count"] == 1

        # Duplicate share_id raises ValueError (409 upstream)
        with pytest.raises(ValueError, match="duplicate"):
            bundle.shares.create(
                share_id="shr_0123456789abcdef",
                owner_id=owner,
                share_key_hash=proof,
                permission_type="read",
                expires_at="2099-01-01T00:00:00+00:00",
                items=[{"data_id": "dat_0123456789abcdef", "rewrapped_dek_b64": "AAAA"}],
            )

        # Ownership scoping (I7)
        assert len(bundle.shares.list_owned(owner)) == 1
        assert bundle.shares.list_owned(other) == []
        assert bundle.shares.get_owned("shr_0123456789abcdef", other) is None
        owned = bundle.shares.get_owned("shr_0123456789abcdef", owner)
        assert owned is not None and len(owned["items"]) == 1

        # Public lookup checks proof + expiry + revocation
        now = "2026-12-10T00:00:00+00:00"
        assert bundle.shares.get_active("shr_0123456789abcdef", "", now) is None
        assert bundle.shares.get_active("shr_0123456789abcdef", "b" * 64, now) is None
        assert (
            bundle.shares.get_active("shr_0123456789abcdef", proof, "2100-01-01T00:00:00+00:00")
            is None
        )
        active = bundle.shares.get_active("shr_0123456789abcdef", proof, now)
        assert active is not None and active["item_count"] == 1

        bundle.shares.increment_access("shr_0123456789abcdef")
        assert bundle.shares.get_owned("shr_0123456789abcdef", owner)["access_count"] == 1

        # Revocation stops public access immediately
        assert (
            bundle.shares.revoke("shr_0123456789abcdef", other, "2026-12-11T00:00:00+00:00")
            is False
        )
        assert (
            bundle.shares.revoke("shr_0123456789abcdef", owner, "2026-12-11T00:00:00+00:00") is True
        )
        assert bundle.shares.get_active("shr_0123456789abcdef", proof, now) is None


class TestAuditAndAlerts:
    def test_audit_chain_and_alerts_roundtrip(self, bundle):
        u = bundle.users.create_user(email="aud@example.com", name="Aud")
        uid = u["user_id"]
        sub = bundle.audit.get_or_create_subject_ref(uid)
        assert bundle.audit.get_subject_ref(uid) == sub
        key = b"test-audit-hmac-key"
        r1 = bundle.audit.append_event(
            subject_ref=sub,
            action="vault.upload",
            resource="dat_01",
            at="2026-12-11T00:00:00+00:00",
            ip_hash="abc",
            payload={"k": "v"},
            hmac_key=key,
        )
        r2 = bundle.audit.append_event(
            subject_ref=sub,
            action="vault.download",
            resource="dat_01",
            at="2026-12-11T00:01:00+00:00",
            ip_hash="abc",
            payload=None,
            hmac_key=key,
        )
        assert r1["seq"] == 1 and r2["seq"] == 2
        assert r2["prev_hmac"] == r1["hmac"]
        assert bundle.audit.verify_chain(key) == {
            "chain_valid": True,
            "checked": 2,
            "broken_at": None,
        }

        alt = bundle.audit.create_alert(
            user_id=uid,
            severity="high",
            alert_type="login_lockout",
            description="Locked",
            created_at="2026-12-11T00:02:00+00:00",
        )
        assert len(bundle.audit.list_alerts(user_id=uid)) == 1
        updated = bundle.audit.update_alert(
            alt["alert_id"], user_id=uid, status="acknowledged", resolution_note="ok"
        )
        assert updated["status"] == "acknowledged"
