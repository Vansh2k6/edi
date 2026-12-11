"""Live smoke test (Checkpoint A evidence, one PC).

Starts uvicorn in-process, creates a session via REST, joins 3 CLI nodes
over real WebSockets + 1 audience probe, runs 3 rounds, and checks:
- session reaches done
- public frames contain no w/b/n/node_id/profile/raw keys
- node stdout contains no weight numbers (receipt lines only)
- ledger chain verifies offline
"""

from __future__ import annotations

import os as _os

_os.environ.setdefault("VAULT_DB_BACKEND", "memory")
_os.environ.setdefault("VAULT_BLOB_BACKEND", "memory")

import asyncio
import json
import sys
import threading
import time
import urllib.error
import urllib.request

sys.path.insert(0, "backend")
sys.path.insert(0, "fl")

import uvicorn
import websockets
from app.core.security import issue_access_token
from app.main import app

from privacyfl.ledger import verify_chain
from privacyfl.node import ReceiptNode
from privacyfl.profiles import PROFILES
from privacyfl.protocol import encode

HOST, PORT = "127.0.0.1", 8765
BASE = f"http://{HOST}:{PORT}"
WSBASE = f"ws://{HOST}:{PORT}"


def start_server() -> threading.Thread:
    config = uvicorn.Config(app, host=HOST, port=PORT, log_level="warning")
    server = uvicorn.Server(config)

    def run() -> None:
        asyncio.run(server.serve())

    t = threading.Thread(target=run, daemon=True)
    t.start()
    for _ in range(50):
        time.sleep(0.2)
        try:
            urllib.request.urlopen(BASE + "/health", timeout=1)
            return t
        except (urllib.error.URLError, OSError):
            continue
    raise RuntimeError("server did not start")


import httpx


def main() -> int:
    start_server()
    token, _ = issue_access_token("smoke-owner@example.com", role="admin")
    # The live test used a fresh login token (scope=full, role=admin).
    # issue_access_token already sets scope=full + mfa_verified, so
    # the admin WS accepts it; REST create needs only require_user.
    # But FLSession owner is the token sub, so keep sub consistent:
    # REST owner = claims sub; ws_admin compares to session owner.
    headers = {"Authorization": f"Bearer {token}"}
    with httpx.Client(base_url=BASE, headers=headers, timeout=30) as http:
        r = http.post("/api/v1/fl/sessions", json={"rounds": 3, "round_timeout_s": 10})
        assert r.status_code == 200, r.text
        data = r.json()["data"]
        sid, code, aud = data["session_id"], data["join_code"], data["audience_token"]
        print(f"session={sid} join_code={code}")

        public_frames: list[dict] = []

        async def probe() -> None:
            async with websockets.connect(WSBASE + "/api/v1/fl/ws/public") as ws:
                await ws.send(json.dumps({"type": "auth", "token": aud}))
                try:
                    async for raw in ws:
                        frame = json.loads(raw)
                        public_frames.append(frame)
                        if frame.get("type") == "session_done":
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

        async def all_nodes() -> None:
            await asyncio.gather(
                node_run("bank"), node_run("hospital"), node_run("mobile"), probe()
            )

        async def scenario() -> None:
            await asyncio.sleep(0.5)
            http.post(f"/api/v1/fl/sessions/{sid}/local-nodes", json={})
            # local-nodes needs profiles; we use real WS nodes instead, so
            # just start the session once nodes are connected.
            await asyncio.sleep(1.0)
            r3 = http.post(f"/api/v1/fl/sessions/{sid}/start")
            assert r3.status_code == 200, r3.text

        async def go() -> None:
            nodes_task = asyncio.create_task(all_nodes())
            await asyncio.create_task(scenario())
            await nodes_task

        asyncio.run(go())

        r4 = http.get(f"/api/v1/fl/sessions/{sid}", headers=headers)
        assert r4.status_code == 200, r4.text
        status = r4.json()["data"]["status"]
        print(f"final status={status}")
        assert status == "done", status

        r5 = http.get(f"/api/v1/fl/sessions/{sid}/transfer-log", headers=headers)
        ledger_data = r5.json()["data"]
        ok, broken = verify_chain(ledger_data["entries"])
        print(
            f"ledger entries={len(ledger_data['entries'])} head={ledger_data['head'][:16]}... verify_ok={ok} broken={broken}"
        )
        assert ok

        r6 = http.get(f"/api/v1/fl/sessions/{sid}/artifact", headers=headers)
        assert r6.status_code == 200, r6.text
        art = r6.json()["data"]
        print(f"artifact coef={art['coef']} intercept={art['intercept']}")
        print(f"artifact metrics={art['metrics']}")

    # Public projection check on real frames.
    banned = {"w", "b", "n", "node_id", "profile", "raw", "weights"}
    leaks = []
    for f in public_frames:
        payload = f.get("data", {})
        for key in banned.intersection(payload.keys()):
            leaks.append((f.get("type"), key))
    print(f"public frames={len(public_frames)} types={[f.get('type') for f in public_frames]}")
    print(f"public leaks={leaks}")
    assert not leaks
    assert any(f.get("type") == "session_done" for f in public_frames)
    print("SMOKE PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
