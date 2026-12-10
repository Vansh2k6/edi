# ruff: noqa: S101, S105, S608 — diagnostic script: asserts are the point.
"""End-to-end smoke test for the Supabase migration.

Run with backend/.env filled in (VAULT_DB_BACKEND/BLOB=supabase):

    ./venv/Scripts/python.exe scripts/smoke_supabase.py

Exercises every store Protocol against the real Supabase Postgres and the
blob store against real Storage, then CLEANS UP after itself (all rows and
objects deleted). Idempotent: creates the private bucket if missing.
"""
from __future__ import annotations

import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import httpx  # noqa: E402

OK_MARK = "  [PASS] {}"
ERR_MARK = "  [FAIL] {} — {}"


def main() -> int:
    import app.core.config  # noqa: F401 - importing loads backend/.env into os.environ
    import app.store.container as container  # applies DDL on import (supabase mode)
    from app.store.supabase.container import SupabaseBlobStore

    results: list[bool] = []

    def check(label: str, fn) -> None:
        try:
            fn()
            print(OK_MARK.format(label))
            results.append(True)
        except Exception as e:  # noqa: BLE001
            print(ERR_MARK.format(label, f"{type(e).__name__}: {e}"))
            results.append(False)

    async def _dispose(engine) -> None:
        await engine.dispose()

    print(
        f"backend: db={os.environ.get('VAULT_DB_BACKEND')} "
        f"blob={os.environ.get('VAULT_BLOB_BACKEND')}"
    )
    print(
        "store types:",
        type(container.users).__name__,
        type(container.keys).__name__,
        type(container.kv).__name__,
        type(container.files).__name__,
    )

    # --- ensure the private blob bucket exists -----------------------------
    url = os.environ["SUPABASE_URL"].rstrip("/")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    bucket = os.environ.get("SUPABASE_STORAGE_BUCKET", "vault-blobs")
    hdr = {
        "Authorization": f"Bearer {key}",
        "apikey": key,
        "Content-Type": "application/json",
    }
    r = httpx.get(f"{url}/storage/v1/bucket/{bucket}", headers=hdr, timeout=30)
    if r.status_code == 200:
        print(f"bucket '{bucket}': exists (public={r.json().get('public')})")
    else:
        r2 = httpx.post(
            f"{url}/storage/v1/bucket",
            headers=hdr,
            content=b'{"name": "' + bucket.encode() + b'", "public": false}',
            timeout=30,
        )
        ok = r2.status_code in (200, 201, 409)
        print(f"bucket '{bucket}': {'created' if ok else 'CREATE FAILED'} ({r2.status_code})")
        if not ok:
            print(r2.text[:300])
            return 1

    # --- pre-clean leftovers from any previous smoke run (best-effort) -------
    def pre_clean() -> None:
        from sqlalchemy import text
        from sqlalchemy.ext.asyncio import create_async_engine

        eng = create_async_engine(os.environ["DATABASE_URL"])

        async def _go() -> None:
            async with eng.begin() as conn:
                await conn.execute(
                    text("DELETE FROM kek_blob WHERE user_id IN"
                         " (SELECT user_id FROM app_user WHERE email = 'smoke-test@example.com')")
                )
                await conn.execute(
                    text("DELETE FROM recovery_blob WHERE user_id IN"
                         " (SELECT user_id FROM app_user WHERE email = 'smoke-test@example.com')")
                )
                await conn.execute(
                    text("DELETE FROM recovery_confirmation WHERE user_id IN"
                         " (SELECT user_id FROM app_user WHERE email = 'smoke-test@example.com')")
                )
                await conn.execute(
                    text("DELETE FROM vault_file WHERE owner_id IN"
                         " (SELECT user_id FROM app_user WHERE email = 'smoke-test@example.com')")
                )
                await conn.execute(
                    text("DELETE FROM app_user WHERE email = 'smoke-test@example.com'")
                )

        try:
            asyncio.run(_go())
        finally:
            asyncio.run(_dispose(eng))
        SupabaseBlobStore(url, key, bucket).delete("dat_4567890abcdef123")
        container.kv.pop("smoke:otp")
        container.kv.pop("smoke:ctr")

    check("Pre-clean (idempotent reruns)", pre_clean)

    # --- KV -------------------------------------------------------------------
    def kv_roundtrip():
        container.kv.set("smoke:otp", "123456", ttl_s=120)
        assert container.kv.get("smoke:otp") == "123456"
        assert container.kv.incr("smoke:ctr", ttl_s=120) == 1
        assert container.kv.incr("smoke:ctr") == 2
        assert container.kv.pop("smoke:otp") == "123456"
        container.kv.pop("smoke:ctr")

    check("KV set/get/incr/pop (TTL)", kv_roundtrip)

    # --- users -----------------------------------------------------------------
    email = "smoke-test@example.com"
    uid_box: list[str] = []

    def user_roundtrip():
        container.users.create_user(
            email=email,
            name="Smoke",
            password_hash="x" * 60,
            identity_status="pending",
            mfa_status="none",
            email_verified=False,
            created_at="2026-09-28T00:00:00+00:00",
        )
        u = container.users.get_user_by_email(email)
        assert u and u["user_id"].startswith("usr_")
        container.users.update_user(u["user_id"], mfa_status="active", email_verified=True)
        assert container.users.get_user(u["user_id"])["mfa_status"] == "active"
        uid_box.append(u["user_id"])

    check("User create/get-by-email/update", user_roundtrip)

    uid = uid_box[0] if uid_box else "usr_missing"

    # --- wrapped-key blobs -------------------------------------------------------
    def key_roundtrip():
        container.keys.set_kek_blob(
            uid, "SMOKE_WRAPPED_KEK", {"m": 65536, "t": 3, "p": 1}, "SMOKE_SALT"
        )
        b = container.keys.get_kek_blob(uid)
        assert b["wrapped_kek_b64"] == "SMOKE_WRAPPED_KEK"
        assert b["salt_b64"] == "SMOKE_SALT"
        container.keys.set_recovery_blob(uid, "SMOKE_REC", "SMOKE_IV")
        assert container.keys.get_recovery_blob(uid)["iv_b64"] == "SMOKE_IV"
        container.keys.set_recovery_confirmed(uid, "2026-09-28T00:00:00+00:00")
        assert container.keys.get_recovery_confirmed_at(uid)

    check("KeyStore opaque blobs (kek/recovery/confirm)", key_roundtrip)

    # --- files --------------------------------------------------------------------
    data_id = "dat_4567890abcdef123"  # 16 hex chars after dat_
    object_key = f"{uid}/{data_id}"

    def file_roundtrip():
        rec = container.files.create(
            owner_id=uid,
            data_id=data_id,
            object_key=object_key,
            category="Identity",
            auto_category="Financial",
            mismatch_flag=True,
            size_bytes=11,
            uploaded_at="2026-09-28T00:00:00+00:00",
            status="active",
        )
        assert rec["data_id"] == data_id
        assert container.files.get_owned(data_id, "usr_other") is None  # I7
        assert container.files.get_owned(data_id, uid)["category"] == "Identity"
        assert len(container.files.list_owned(uid)) == 1

    check("FileRegistry create/ownership/list (H1+I7)", file_roundtrip)

    # --- blob roundtrip (real Storage) ----------------------------------------------
    blob = SupabaseBlobStore(url, key, bucket)
    payload = b"smoke-ciphertext-\x00\x01\x02"

    def blob_roundtrip():
        blob.put(object_key, payload)
        assert blob.exists(object_key)
        assert blob.get(object_key) == payload

    check("BlobStore put/get/exists (Supabase Storage)", blob_roundtrip)

    # --- cleanup -----------------------------------------------------------------------
    def cleanup() -> None:
        blob.delete(object_key)
        assert not blob.exists(object_key)
        container.files.delete(data_id)
        container.kv.pop("smoke:otp")
        container.kv.pop("smoke:ctr")

        from sqlalchemy import text
        from sqlalchemy.ext.asyncio import create_async_engine

        eng = create_async_engine(os.environ["DATABASE_URL"])

        async def _go() -> None:
            async with eng.begin() as conn:
                for table in ("kek_blob", "recovery_blob", "recovery_confirmation"):
                    await conn.execute(
                        text(f"DELETE FROM {table} WHERE user_id = :u"), {"u": uid}  # noqa: S608
                    )
                await conn.execute(text("DELETE FROM app_user WHERE user_id = :u"), {"u": uid})

        try:
            asyncio.run(_go())
        finally:
            asyncio.run(_dispose(eng))

        u = container.users.get_user_by_email(email)
        assert u is None, "user row should be gone"

    check("Cleanup (rows + blob deleted)", cleanup)

    print("\nSMOKE RESULT:", "PASS" if all(results) else "FAIL")
    return 0 if all(results) else 1


if __name__ == "__main__":
    code = main()
    # Hard-exit: skip interpreter teardown noise from daemon bridge threads.
    import os

    os._exit(code)
