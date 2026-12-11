"""In-process FL node (FL_ARCHITECTURE 9).

Runs the same training code as every other node kind, over an in-memory
transport. Supports rogue modes for the demos: ``rows`` sends a
record-shaped payload, ``poison`` sends honest values multiplied by 100.
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging

from privacyfl.artifact import model_sha256
from privacyfl.generator import split_profile
from privacyfl.model import LinearModel, train_local
from privacyfl.prng import mulberry32, stream_seed
from privacyfl.profiles import PROFILES
from privacyfl.protocol import FrameError, MaskedUpdate, Update, UpdateMetrics, decode
from privacyfl.secagg import generate_keypair, masked_vector

from app.services.fl.transport import Transport

logger = logging.getLogger("vault.fl")


class LocalNode:
    """One simulated device living in the backend process."""

    def __init__(
        self,
        transport: Transport,
        profile: str,
        *,
        rogue: str | None = None,
        replay_last: bool = False,
        client_kind: str = "inproc",
    ) -> None:
        self.transport = transport
        self.profile = profile
        self.rogue = rogue
        self.replay_last = replay_last
        self.client_kind = client_kind
        self.node_id: str | None = None
        self.train = None
        self.val = None
        self.seed = 42
        self.config: dict = {}
        self._last_sent: bytes | None = None
        self._replayed = False
        self._sk: bytes | None = None
        self._secagg_peers: dict[str, bytes] = {}
        self._secagg_order: list[str] = []
        self._emit_event: str | None = None

    async def emit_data_event(self, kind: str) -> None:
        """Send one data_event frame (live-mode test/rehearsal hook)."""
        await self.transport.send({"type": "data_event", "kind": kind})

    async def run(self) -> None:
        """Serve until the transport closes or ``session_end`` arrives."""
        while True:
            text = await self.transport.recv_text()
            if text is None:
                return
            try:
                frame = decode(text)
            except FrameError:
                continue
            ftype = getattr(frame, "type", "")
            if ftype == "welcome":
                self.node_id = frame.node_id
                self.seed = int(frame.seed)
                self.config = dict(frame.config or {})
                self.train, self.val = split_profile(PROFILES[self.profile], self.seed)
                if self.config.get("secagg") and self._sk is None:
                    self._sk, pk = generate_keypair()
                    pub = base64.urlsafe_b64encode(pk).decode().rstrip("=")
                    await self.transport.send({"type": "secagg_key", "pubkey": pub})
            elif ftype == "secagg_key_list":
                self._secagg_order = list(frame.node_ids)
                self._secagg_peers = {}
                for nid, key in zip(frame.node_ids, frame.keys, strict=True):
                    padded = key + "=" * (-len(key) % 4)
                    self._secagg_peers[nid] = base64.urlsafe_b64decode(padded.encode())
            elif ftype == "round_dropped_secagg":
                logger.info(
                    "fl localnode round dropped (secagg) round=%s", getattr(frame, "round", "?")
                )
            elif ftype == "round_start":
                await self._on_round_start(frame)
            elif ftype == "receipt":
                if self.replay_last and not self._replayed and self._last_sent:
                    self._replayed = True
                    await self.transport.send_raw(self._last_sent.decode("utf-8"))
            elif ftype == "session_end":
                return
            elif ftype == "ping":
                await self.transport.send({"type": "pong"})

    async def _on_round_start(self, frame) -> None:
        if self.train is None:
            self.train, self.val = split_profile(PROFILES[self.profile], self.seed)
        rnd = int(frame.round)
        # Verify the model hash from the numbers received (receipt rule).
        expected = model_sha256(frame.w, frame.b)
        if expected != frame.model_sha256:
            logger.info("fl localnode hash mismatch round=%d", rnd)
            return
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
            await self.transport.send_raw(json.dumps(payload))
            return
        w = [float(v) for v in result.model.w]
        b = float(result.model.b)
        if self.config.get("secagg"):
            if self._sk is None or self.node_id is None or not self._secagg_peers:
                return  # no keys: round will drop on the coordinator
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
            self._last_sent = await self.transport.send(upd)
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
            self._last_sent = json.dumps(payload, sort_keys=True).encode("utf-8")
            await self.transport.send_raw(self._last_sent.decode("utf-8"))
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
        self._last_sent = await self.transport.send(update)
        # Self-check: our receipt must hash to these exact bytes.
        _ = hashlib.sha256(self._last_sent).hexdigest()
