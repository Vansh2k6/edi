"""Audience probe: prints public-channel frames (FL_ARCHITECTURE 10.1).

Connects to /ws/public with an audience token (first message only) and
prints each projected frame. Use it to prove the public server-side
projection from a second screen: no weights, ids, or counts ever appear.

Usage:
    python -m privacyfl.probe --token <audience-token> --server ws://127.0.0.1:8000
"""
from __future__ import annotations

import argparse
import asyncio
import json

import websockets

BANNER = "Simulated — separate devices on synthetic data."


async def _main(args: argparse.Namespace) -> int:
    url = args.server.rstrip("/") + "/api/v1/fl/ws/public"
    print(BANNER, flush=True)
    async with websockets.connect(url) as ws:
        await ws.send(json.dumps({"type": "auth", "token": args.token}))
        async for raw in ws:
            print(raw, flush=True)
            try:
                frame = json.loads(raw)
            except ValueError:
                continue
            if isinstance(frame, dict) and frame.get("type") == "session_done":
                return 0
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="privacyfl.probe",
        description="Public FL probe. Simulated — separate devices on synthetic data.",
    )
    parser.add_argument("--token", required=True, help="audience token from the admin console")
    parser.add_argument("--server", default="ws://127.0.0.1:8000")
    args = parser.parse_args(argv)
    return asyncio.run(_main(args))


if __name__ == "__main__":
    raise SystemExit(main())
