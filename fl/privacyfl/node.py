"""Standalone FL node CLI (FL_ARCHITECTURE 9).

Connects to the coordinator /ws/node channel, trains honestly on its
synthetic profile data, and prints RECEIPT LINES ONLY by default — no
weight numbers ever reach this terminal.

Flagged dev modes (never default):
  --wire-log          also print the full raw wire frame per direction
  --dump-received     also print the numeric weights received (coordinator->node)
  --rogue rows        send a record-shaped payload (demo of SCHEMA_VIOLATION)
  --rogue poison      send honest values x100 (demo of UPDATE_OUT_OF_BOUNDS)
  --replay-last       resend the last update once (demo of DUPLICATE_UPDATE)
  --emit-event KIND   send one data_event after joining (live mode dev flag)

Usage:
    python -m privacyfl.node --code ABCD1234 --profile bank --server ws://127.0.0.1:8000
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import hashlib
import json
import sys

import websockets

from .artifact import model_sha256
from .generator import split_profile
from .model import LinearModel, train_local
from .prng import mulberry32, stream_seed
from .profiles import PROFILES
from .protocol import FrameError, MaskedUpdate, Update, UpdateMetrics, decode, encode
from .secagg import generate_keypair, masked_vector

BANNER = "Simulated — separate devices on synthetic data."


class ReceiptNode:
    def __init__(
        self,
        *,
        profile: str,
        wire_log: bool = False,
        dump_received: bool = False,
        rogue: str | None = None,
        replay_last: bool = False,
        emit_event: str | None = None,
    ) -> None:
        self.profile = profile
        self.wire_log = wire_log
        self.dump_received = dump_received
        self.rogue = rogue
        self.replay_last = replay_last
        self.emit_event = emit_event
        self._emitted = False
        self.node_id: str | None = None
        self.seed = 42
        self.config: dict = {}
        self.train = None
        self.val = None
        self._last_sent: bytes | None = None
        self._replayed = False
        self._sk: bytes | None = None
        self._secagg_peers: dict[str, bytes] = {}
        self._secagg_order: list[str] = []

    def _log(self, direction: str, raw: bytes) -> None:
        if self.wire_log:
            print(f"[{direction}] {raw.decode('utf-8', errors='replace')}", flush=True)

    def _receipt_line(self, kind: str, round_no: int, raw: bytes, extra: str = "") -> None:
        digest = hashlib.sha256(raw).hexdigest()
        print(
            f"receipt round={round_no} kind={kind} bytes={len(raw)} sha256={digest}{extra}",
            flush=True,
        )

    async def run(self, ws, code: str) -> None:
        profile = PROFILES[self.profile]
        hello = {
            "type": "hello",
            "code": code,
            "profile": self.profile,
            "client_kind": "cli",
            "n_train": profile.n_train,
            "proto_version": 1,
        }
        await ws.send(encode(hello).decode())
        print(f"connected as {self.profile} — {BANNER}", flush=True)
        async for raw_text in ws:
            raw = raw_text.encode() if isinstance(raw_text, str) else bytes(raw_text)
            self._log("in", raw)
            try:
                frame = decode(raw)
            except FrameError as exc:
                print(f"bad frame from coordinator: {exc}", flush=True)
                continue
            ftype = getattr(frame, "type", "")
            if ftype == "welcome":
                self.node_id = frame.node_id
                self.seed = int(frame.seed)
                self.config = dict(frame.config or {})
                self.train, self.val = split_profile(profile, self.seed)
                print(f"welcome node_id={self.node_id} profile={self.profile}", flush=True)
                if self.emit_event and not self._emitted:
                    self._emitted = True
                    raw_out = encode({"type": "data_event", "kind": self.emit_event})
                    await ws.send(raw_out.decode())
                    self._log("out", raw_out)
                if self.config.get("secagg") and self._sk is None:
                    self._sk, pk = generate_keypair()
                    pub = base64.urlsafe_b64encode(pk).decode().rstrip("=")
                    raw_out = encode({"type": "secagg_key", "pubkey": pub})
                    await ws.send(raw_out.decode())
                    self._log("out", raw_out)
            elif ftype == "secagg_key_list":
                self._secagg_order = list(frame.node_ids)
                self._secagg_peers = {}
                for nid, key in zip(frame.node_ids, frame.keys, strict=True):
                    padded = key + "=" * (-len(key) % 4)
                    self._secagg_peers[nid] = base64.urlsafe_b64decode(padded.encode())
                print(f"secagg keys received ({len(self._secagg_peers)} peers)", flush=True)
            elif ftype == "round_dropped_secagg":
                print(f"round {frame.round} dropped (secagg): {frame.reason}", flush=True)
            elif ftype == "round_start":
                await self._on_round_start(ws, frame)
            elif ftype == "receipt":
                self._receipt_line("receipt", int(frame.round), raw)
                if frame.accepted:
                    print(f"round {frame.round} accepted ({frame.bytes} bytes)", flush=True)
                else:
                    print(f"round {frame.round} REJECTED", flush=True)
                if self.replay_last and not self._replayed and self._last_sent:
                    self._replayed = True
                    await ws.send(self._last_sent.decode())
                    self._log("out", self._last_sent)
            elif ftype == "error":
                print(f"error code={frame.code} message={frame.message}", flush=True)
            elif ftype == "round_end":
                print(
                    f"round {frame.round} done mae={frame.global_mae:.4f} r2={frame.global_r2:.4f}",
                    flush=True,
                )
            elif ftype == "session_end":
                print(f"session_end status={frame.status}", flush=True)
                return
            elif ftype == "ping":
                await ws.send(encode({"type": "pong"}).decode())

    async def _on_round_start(self, ws, frame) -> None:
        rnd = int(frame.round)
        expected = model_sha256(frame.w, frame.b)
        verified = expected == frame.model_sha256
        self._receipt_line(
            "round_start",
            rnd,
            encode(frame) if verified else b"",
            " verified=true" if verified else " verified=false",
        )
        if not verified:
            print(f"round {rnd}: model hash mismatch, refusing to train", flush=True)
            return
        if self.dump_received:
            print(f"received w={list(frame.w)} b={frame.b}", flush=True)
        if self.train is None:
            self.train, self.val = split_profile(PROFILES[self.profile], self.seed)
        hparams = dict(getattr(frame, "hparams", {}) or {})
        cfg = {**self.config, **hparams}
        init = LinearModel(list(frame.w), float(frame.b))
        result = train_local(
            self.train,
            self.val,
            epochs=int(cfg.get("local_epochs", 2)),
            lr=float(cfg.get("lr", 0.3)),
            batch=int(cfg.get("batch", 32)),
            next_unit=mulberry32(stream_seed(self.seed, self.profile, f"train_r{rnd}")),
            init=init,
        )
        if self.rogue == "rows":
            payload = {
                "type": "update",
                "round": rnd,
                "rows": [
                    {"category": "Financial", "count": 3, "age": 2.5},
                    {"category": "Medical", "count": 1, "age": 0.4},
                ],
            }
            raw = json.dumps(payload).encode()
            self._last_sent = raw
            await ws.send(raw.decode())
            self._log("out", raw)
            return
        w = [float(v) for v in result.model.w]
        b = float(result.model.b)
        if self.config.get("secagg"):
            if self._sk is None or self.node_id is None or not self._secagg_peers:
                return
            masked = masked_vector(
                [*w, b],
                int(result.n),
                own_id=self.node_id,
                peer_pks=self._secagg_peers,
                order=self._secagg_order,
                round_no=rnd,
                own_sk=self._sk,
            )
            upd = MaskedUpdate(
                type="masked_update",
                round=rnd,
                masked=[int(v) for v in masked],
                n=int(result.n),
                metrics=UpdateMetrics(
                    train_loss=max(result.train_loss, 0.0),
                    global_mae_on_local_val=max(result.global_mae_on_local_val, 0.0),
                ),
            )
            raw = encode(upd)
            self._last_sent = raw
            await ws.send(raw.decode())
            self._log("out", raw)
            return
        if self.rogue == "poison":
            payload = {
                "type": "update",
                "round": rnd,
                "w": [v * 100 for v in w],
                "b": b * 100,
                "n": result.n,
                "metrics": {
                    "train_loss": max(result.train_loss, 0.0),
                    "global_mae_on_local_val": max(result.global_mae_on_local_val, 0.0),
                },
            }
            raw = json.dumps(payload, sort_keys=True).encode()
            self._last_sent = raw
            await ws.send(raw.decode())
            self._log("out", raw)
            return
        update = Update(
            type="update",
            round=rnd,
            w=w,
            b=b,
            n=result.n,
            metrics=UpdateMetrics(
                train_loss=max(result.train_loss, 0.0),
                global_mae_on_local_val=max(result.global_mae_on_local_val, 0.0),
            ),
        )
        raw = encode(update)
        self._last_sent = raw
        await ws.send(raw.decode())
        self._log("out", raw)


async def _main(args: argparse.Namespace) -> int:
    if args.profile not in PROFILES:
        print(f"unknown profile: {args.profile}", file=sys.stderr)
        return 2
    url = args.server.rstrip("/") + "/api/v1/fl/ws/node"
    node = ReceiptNode(
        profile=args.profile,
        wire_log=args.wire_log,
        dump_received=args.dump_received,
        rogue=args.rogue,
        replay_last=args.replay_last,
        emit_event=args.emit_event,
    )
    async with websockets.connect(url) as ws:
        await node.run(ws, args.code)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="privacyfl.node",
        description="FL node: receipt lines only. Simulated — separate devices on synthetic data.",
    )
    parser.add_argument(
        "--code", required=True, help="8-character join code from the admin console"
    )
    parser.add_argument("--profile", required=True, choices=sorted(PROFILES))
    parser.add_argument("--server", default="ws://127.0.0.1:8000")
    parser.add_argument("--wire-log", action="store_true", help="dev only: print raw frames")
    parser.add_argument(
        "--dump-received", action="store_true", help="dev only: print received weights"
    )
    parser.add_argument("--rogue", choices=["rows", "poison"], default=None)
    parser.add_argument("--replay-last", action="store_true")
    parser.add_argument(
        "--emit-event",
        choices=["upload", "share", "revoke", "reclassify", "delete"],
        default=None,
        help="dev only: send one data_event after joining (live mode)",
    )
    args = parser.parse_args(argv)
    return asyncio.run(_main(args))


if __name__ == "__main__":
    raise SystemExit(main())
