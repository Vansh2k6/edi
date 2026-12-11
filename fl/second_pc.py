"""Live test as a second simulated PC (one real server, two clients).

Client A ("PC 1", this script's main flow) and Client B ("PC 2", a
separate subprocess with its own HTTP client and User-Agent) both use
the public REST + WebSocket APIs against a real uvicorn server:

- A registers a real account, completes the full onboarding, uploads a
  synthetic demo file (ciphertext only), and creates a share link.
- A is promoted to admin with the real make_admin store call, then
  logs in again (real JWT, role=admin) and creates an FL session.
- B registers its own real account, downloads the shared file through
  the public share link (proof header required), and uploads a file
  of its own.
- B joins the FL session over a real WebSocket as the `mobile` node
  (a separate OS process), plus two in-process WS nodes. PC 2's node
  output must contain no weight numbers (receipt lines only).
- The audience gets summaries only; the ledger is downloaded and
  verified offline after A revokes the join codes.

Prints one evidence line per check. Exit code 0 only if all pass.
Run:  backend/venv/Scripts/python.exe fl/second_pc.py
"""

from __future__ import annotations

import os

os.environ.setdefault("VAULT_DB_BACKEND", "memory")
os.environ.setdefault("VAULT_BLOB_BACKEND", "memory")

import asyncio
import base64
import hashlib
import json
import secrets
import subprocess
import sys
import threading
import time

sys.path.insert(0, "backend")
sys.path.insert(0, "fl")

import httpx
import uvicorn
import websockets
from app.main import app

from privacyfl.ledger import verify_chain
from privacyfl.node import ReceiptNode
from privacyfl.profiles import PROFILES
from privacyfl.protocol import encode

HOST, PORT = "127.0.0.1", 8766
BASE = f"http://{HOST}:{PORT}"
WSBASE = f"ws://{HOST}:{PORT}"
PW = "correct-horse-battery"
RESULTS: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    RESULTS.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name}  {detail}")


def start_server() -> threading.Thread:
    server = uvicorn.Server(uvicorn.Config(app, host=HOST, port=PORT, log_level="warning"))

    def run() -> None:
        asyncio.run(server.serve())

    t = threading.Thread(target=run, daemon=True)
    t.start()
    for _ in range(60):
        time.sleep(0.2)
        try:
            httpx.get(BASE + "/health", timeout=1)
            return t
        except httpx.HTTPError:
            continue
    raise RuntimeError("server did not start")


def onboard(http: httpx.Client, email: str) -> dict:
    r = http.post(
        "/api/v1/auth/register", json={"email": email, "password": PW, "name": "Live Test"}
    )
    assert r.status_code == 201, r.text
    # Codes are delivered by SMTP; never exposed through the application API.
    import re

    messages = httpx.get("http://127.0.0.1:8025/api/v2/messages?limit=100", timeout=5).json()[
        "items"
    ]
    message = next(
        m for m in messages if any(f"{to['Mailbox']}@{to['Domain']}" == email for to in m["To"])
    )
    otp = re.search(r"code: (\d{6})", message["Content"]["Body"])[1]
    r = http.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": otp})
    assert r.status_code == 200, r.text
    h = {"Authorization": f"Bearer {r.json()['data']['access_token']}"}
    wrapped = base64.b64encode(secrets.token_bytes(48)).decode()
    salt = base64.b64encode(secrets.token_bytes(16)).decode()
    assert (
        http.post(
            "/api/v1/auth/register-kek",
            headers=h,
            json={
                "wrapped_kek_b64": wrapped,
                "kdf_params": {"m": 65536, "t": 3, "p": 1},
                "salt_b64": salt,
            },
        ).status_code
        == 200
    )
    assert (
        http.post(
            "/api/v1/auth/register-recovery",
            headers=h,
            json={
                "wrapped_kek_b64": wrapped,
                "iv_b64": base64.b64encode(secrets.token_bytes(12)).decode(),
            },
        ).status_code
        == 200
    )
    assert (
        http.post(
            "/api/v1/auth/recovery/confirm",
            headers=h,
            json={"confirmed_at": "2026-12-11T00:00:00Z"},
        ).status_code
        == 200
    )
    r = http.post("/api/v1/auth/mfa/enroll", headers=h)
    assert r.status_code == 200, r.text
    import pyotp

    code_now = pyotp.TOTP(r.json()["data"]["secret"]).now()
    r = http.post("/api/v1/auth/mfa/verify", headers=h, json={"totp_code": code_now})
    assert r.status_code == 200, r.text
    backups = r.json()["data"]["backup_codes"]
    r = http.post("/api/v1/auth/login", json={"email": email, "password": PW})
    tok = r.json()["data"]["session_token"]
    r = http.post("/api/v1/auth/login/mfa", json={"session_token": tok, "backup_code": backups[0]})
    assert r.status_code == 200, r.text
    return {"access_token": r.json()["data"]["access_token"], "backup_codes": backups[1:]}


def upload(http: httpx.Client, token: str, name: str, payload: bytes) -> str:
    data_id = "dat_" + secrets.token_hex(8)
    fake_ct = payload + b"\x00" * 16
    r = http.post(
        "/api/v1/vault/upload",
        headers={
            "Authorization": f"Bearer {token}",
            "X-Checksum-SHA256": hashlib.sha256(fake_ct).hexdigest(),
        },
        files={"file": (name, fake_ct, "application/octet-stream")},
        data={
            "user_category": "Communication",
            "auto_category": "Communication",
            "confidence": "0.3",
            "wrapped_dek_b64": base64.b64encode(secrets.token_bytes(60)).decode(),
            "iv_b64": base64.b64encode(secrets.token_bytes(16)).decode(),
            "filename_ct_b64": base64.b64encode(b"name").decode(),
            "filename_iv_b64": base64.b64encode(secrets.token_bytes(16)).decode(),
            "data_id": data_id,
        },
    )
    assert r.status_code == 201, r.text
    return data_id


def _session_has_mobile(http: httpx.Client, sid: str, headers: dict) -> bool:
    try:
        r = http.get(f"/api/v1/fl/sessions/{sid}", headers=headers, timeout=5)
        nodes = r.json()["data"].get("nodes") or []
        return any(n.get("profile") == "mobile" and n.get("connected") for n in nodes)
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return False


def main() -> int:
    start_server()
    from app.store.container import users as user_store

    with httpx.Client(base_url=BASE, timeout=30) as a:
        pc1_email = f"pc1-{secrets.token_hex(4)}@example.com"
        pc2_email = f"pc2-{secrets.token_hex(4)}@example.com"
        a_ctx = onboard(a, pc1_email)
        me = a.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {a_ctx['access_token']}"})
        check(
            "PC1 real account onboard (register/OTP/KEK/recovery/MFA/login)",
            me.status_code == 200,
            me.text[:120],
        )

        data_id = upload(
            a, a_ctx["access_token"], "synthetic_chat_export.txt", b"SYNTHETIC SPECIMEN demo file"
        )
        check("PC1 uploaded synthetic file to vault", bool(data_id), data_id)

        # Promote via the real store call behind backend/scripts/make_admin.py.
        user = user_store.get_user_by_email(pc1_email)
        user_store.update_user(user["user_id"], role="admin")
        a_ctx["access_token"] = onboard_login(a, pc1_email, a_ctx["backup_codes"][0])
        me2 = a.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {a_ctx['access_token']}"})
        check(
            "PC1 promoted to admin, fresh login token has role=admin",
            me2.status_code == 200 and me2.json()["data"].get("role") == "admin",
            str(me2.json()["data"].get("role")),
        )

        share_id = "shr_" + secrets.token_hex(8)
        proof_hash = hashlib.sha256(b"live-test-share-proof").hexdigest()
        r = a.post(
            "/api/v1/shares",
            headers={"Authorization": f"Bearer {a_ctx['access_token']}"},
            json={
                "share_id": share_id,
                "data_ids": [data_id],
                "expires_in_hours": 24,
                "permission_type": "download",
                "recipient_label": "PC2",
                "access_mode": "unlimited",
                "share_key_hash": proof_hash,
                "items": [
                    {
                        "data_id": data_id,
                        "rewrapped_dek_b64": base64.b64encode(secrets.token_bytes(60)).decode(),
                    }
                ],
            },
        )
        check("PC1 created share link", r.status_code == 201, r.text[:160])

        ah = {"Authorization": f"Bearer {a_ctx['access_token']}"}
        r = a.post("/api/v1/fl/sessions", headers=ah, json={"rounds": 3, "round_timeout_s": 15})
        assert r.status_code == 200, r.text
        sess = r.json()["data"]
        sid, code, aud = sess["session_id"], sess["join_code"], sess["audience_token"]
        print(f"fl session={sid} join_code={code}")

        # ---- PC 2: separate process, runs in parallel (joins as mobile) ----
        pc2_proc = subprocess.Popen(
            [sys.executable, "fl/second_pc.py", "--pc2", share_id, proof_hash, code, pc2_email],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )

        # ---- in-process WS nodes + run ----
        async def go() -> list[dict]:
            pub: list[dict] = []

            async def probe() -> None:
                async with websockets.connect(WSBASE + "/api/v1/fl/ws/public") as ws:
                    await ws.send(json.dumps({"type": "auth", "token": aud}))
                    try:
                        async for raw in ws:
                            f = json.loads(raw)
                            pub.append(f)
                            if f.get("type") == "session_done":
                                return
                    except (websockets.WebSocketException, ConnectionError, TimeoutError):
                        return

            async def node_run(profile: str) -> None:
                node = ReceiptNode(profile=profile)
                async with websockets.connect(WSBASE + "/api/v1/fl/ws/node") as ws:
                    hello = {
                        "type": "hello",
                        "code": code,
                        "profile": profile,
                        "client_kind": "cli",
                        "n_train": PROFILES[profile].n_train,
                        "proto_version": 1,
                    }
                    await ws.send(encode(hello).decode())
                    await node.run(ws, code)

            async def starter() -> None:
                await asyncio.sleep(6.0)
                r3 = a.post(f"/api/v1/fl/sessions/{sid}/start", headers=ah)
                assert r3.status_code == 200, r3.text

            await asyncio.gather(starter(), probe(), node_run("bank"), node_run("hospital"))
            return pub

        # Wait (sync poll) until PC2's mobile node has registered.
        for _ in range(450):
            if _session_has_mobile(a, sid, ah):
                break
            time.sleep(0.2)
        pub = asyncio.run(go())

        pc2_out, _ = pc2_proc.communicate(timeout=240)
        print("--- PC2 subprocess output ---")
        print(pc2_out.strip()[-1500:])
        pc2 = {
            "share_download_ok": False,
            "account_upload_ok": False,
            "node_weights_free": False,
            "join_check_ok": False,
            "detail": "no result",
            "detail2": "",
            "node_detail": "",
            "join_detail": "",
        }
        for line in pc2_out.splitlines():
            if line.startswith("PC2RESULT "):
                pc2 = json.loads(line[len("PC2RESULT ") :])
        check(
            "PC2 (separate process) downloaded shared file with proof header",
            pc2["share_download_ok"],
            pc2["detail"],
        )
        check(
            "PC2 (separate process) created own account + uploaded own file",
            pc2["account_upload_ok"],
            pc2["detail2"],
        )
        check(
            "PC2 node joined FL as mobile, receipts only (no weight numbers)",
            pc2["node_weights_free"],
            pc2["node_detail"],
        )
        check(
            "PC2 join/check endpoint accepted the code before joining",
            pc2["join_check_ok"],
            pc2["join_detail"],
        )
        banned = {"w", "b", "n", "node_id", "profile", "raw", "weights"}
        leaks = [
            (f.get("type"), k)
            for f in pub
            for k in banned.intersection((f.get("data") or {}).keys())
        ]
        check(
            "Audience public channel: summaries only, no weight/id/raw leaks",
            not leaks and any(f.get("type") == "session_done" for f in pub),
            f"frames={len(pub)} leaks={leaks}",
        )

        fin = a.get(f"/api/v1/fl/sessions/{sid}", headers=ah)
        check(
            "FL session reached done (3 rounds, PC2 mobile + bank + hospital)",
            fin.json()["data"]["status"] == "done",
            fin.json()["data"]["status"],
        )

        log_r = a.get(f"/api/v1/fl/sessions/{sid}/transfer-log", headers=ah)
        entries = log_r.json()["data"]["entries"]
        ok, broken = verify_chain(entries)
        check(
            "Ledger downloaded and hash chain verified offline",
            ok,
            f"entries={len(entries)} broken={broken}",
        )

        art_r = a.get(f"/api/v1/fl/sessions/{sid}/artifact", headers=ah)
        art = art_r.json()["data"]
        from privacyfl.artifact import verify_artifact

        verify_artifact(art)
        check("Artifact downloaded and HMAC verified", True, f"metrics={art.get('metrics')}")

        r = a.post(f"/api/v1/fl/sessions/{sid}/revoke-codes", headers=ah)
        jc = a.post("/api/v1/fl/join/check", json={"code": code})
        check(
            "Revoke codes: join/check now reads invalid",
            jc.json()["data"].get("valid") is False,
            jc.text[:120],
        )

    failed = [n for n, ok, _ in RESULTS if not ok]
    print(f"\n{len(RESULTS) - len(failed)}/{len(RESULTS)} checks passed")
    if failed:
        print("FAILED:", failed)
        return 1
    print("SECOND-PC LIVE TEST PASS")
    return 0


def onboard_login(http: httpx.Client, email: str, backup: str) -> str:
    r = http.post("/api/v1/auth/login", json={"email": email, "password": PW})
    tok = r.json()["data"]["session_token"]
    r = http.post("/api/v1/auth/login/mfa", json={"session_token": tok, "backup_code": backup})
    assert r.status_code == 200, r.text
    return r.json()["data"]["access_token"]


async def start_pc2(share_id: str, proof_hash: str, code: str) -> subprocess.Popen:
    p = subprocess.Popen(  # noqa: ASYNC220
        [sys.executable, "fl/second_pc.py", "--pc2", share_id, proof_hash, code],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    # Give PC2 time to finish account/download/join-check and connect its node.
    await asyncio.sleep(8.0)
    return p


async def finish_pc2(p: subprocess.Popen) -> dict:
    out, _ = await asyncio.to_thread(p.communicate, timeout=240)
    print("--- PC2 subprocess output ---")
    print(out.strip()[-1500:])
    for line in out.splitlines():
        if line.startswith("PC2RESULT "):
            return json.loads(line[len("PC2RESULT ") :])
    return {
        "share_download_ok": False,
        "account_upload_ok": False,
        "node_weights_free": False,
        "join_check_ok": False,
        "detail": "no result",
        "detail2": "",
        "node_detail": "",
        "join_detail": "",
    }


def run_pc2_client(share_id: str, proof_hash: str, code: str) -> dict:
    """Spawn PC 2 as a separate OS process (this file with --pc2)."""
    p = subprocess.run(
        [sys.executable, "fl/second_pc.py", "--pc2", share_id, proof_hash, code],
        capture_output=True,
        text=True,
        timeout=240,
        check=False,
    )
    print("--- PC2 subprocess output ---")
    print(p.stdout.strip()[-1200:])
    if p.returncode != 0:
        print("--- PC2 stderr ---")
        print(p.stderr.strip()[-800:])
    for line in p.stdout.splitlines():
        if line.startswith("PC2RESULT "):
            return json.loads(line[len("PC2RESULT ") :])
    return {
        "share_download_ok": False,
        "account_upload_ok": False,
        "node_weights_free": False,
        "join_check_ok": False,
        "detail": "no result",
        "detail2": "",
        "node_detail": "",
        "join_detail": "",
    }


def pc2_main(share_id: str, proof_hash: str, code: str, email: str = "pc2@example.com") -> int:
    """Runs in the child process: own account, share download, FL node."""
    out = {
        "share_download_ok": False,
        "account_upload_ok": False,
        "node_weights_free": False,
        "join_check_ok": False,
        "detail": "",
        "detail2": "",
        "node_detail": "",
        "join_detail": "",
    }
    try:
        with httpx.Client(
            base_url=BASE,
            timeout=30,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) PC2-Simulated"},
        ) as b:
            ctx = onboard(b, email)
            did = upload(b, ctx["access_token"], "pc2_note.txt", b"PC2 synthetic note")
            out["account_upload_ok"] = bool(did)
            out["detail2"] = f"own account + upload {did}"

            r = b.post("/api/v1/fl/join/check", json={"code": code})
            out["join_check_ok"] = (
                r.status_code == 200
                and r.json()["data"].get("valid") is True
                and "mobile" in (r.json()["data"].get("free") or [])
            )
            out["join_detail"] = r.text[:120]

            # Share download: first read the share's item list for PC1's file
            # id (proof header authenticates the link), then download it.
            r = b.get(f"/api/v1/shares/{share_id}/access", headers={"X-Share-Proof": proof_hash})
            share_items = (
                (r.json().get("data") or {}).get("items") or [] if r.status_code == 200 else []
            )
            shared_id = share_items[0]["data_id"] if share_items else ""
            r = (
                b.get(
                    f"/api/v1/shares/{share_id}/download/{shared_id}",
                    headers={"X-Share-Proof": proof_hash},
                )
                if shared_id
                else r
            )
            out["share_download_ok"] = r.status_code == 200 and shared_id != "" and shared_id != did
            out["detail"] = (
                f"access items={len(share_items)} download {r.status_code} {r.text[:100]}"
            )

            # FL node: capture stdout, assert receipt lines carry no floats.
            lines: list[str] = []

            async def run_node() -> None:
                node = ReceiptNode(profile="mobile")
                async with websockets.connect(WSBASE + "/api/v1/fl/ws/node") as ws:
                    hello = {
                        "type": "hello",
                        "code": code,
                        "profile": "mobile",
                        "client_kind": "cli",
                        "n_train": PROFILES["mobile"].n_train,
                        "proto_version": 1,
                    }
                    await ws.send(encode(hello).decode())
                    await node.run(ws, code)

            import contextlib
            import io

            async def wrapped() -> None:
                buf = io.StringIO()
                with contextlib.redirect_stdout(buf):
                    await run_node()
                lines.append(buf.getvalue())

            asyncio.run(wrapped())
            text = lines[0] if lines else ""
            import re

            # Receipt lines may show round scores (mae=7.0440). Weight
            # numbers must never appear: check for 6+ decimal places or a
            # bracketed list of 5-6 long decimals (a raw weight vector).
            out["node_weights_free"] = (
                re.search(r"\d+\.\d{5,}", text) is None
                and re.search(r"\[[^\]]*\d+\.\d{3,}", text) is None
                and "round 1 accepted" in text
                and "session_end" in text
            )
            out["node_detail"] = (
                f"lines={len(text.splitlines())} sample={text.strip().splitlines()[:1]}"
            )
    except Exception as exc:  # noqa: BLE001
        out["detail"] = f"exception {type(exc).__name__}: {exc}"
    print("PC2RESULT " + json.dumps(out))
    return 0


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--pc2":
        raise SystemExit(
            pc2_main(args[1], args[2], args[3], args[4] if len(args) > 4 else "pc2@example.com")
        )
    raise SystemExit(main())
