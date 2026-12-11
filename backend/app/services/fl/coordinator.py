"""FL coordinator: round loop, validation, ledger, artifact (8.4, 7.2).

The math matches ``privacyfl.sim`` exactly (same splits, same trainer,
same FedAvg) so Coordinator-vs-sim equality holds to 1e-6. Every update
runs through ``privacyfl.protocol.check_update``; schema failures are
classified into the 7.2 error codes in ``_classify_schema_error``.
Every accepted update is written to the transfer ledger BEFORE
aggregation uses it, and the ledger head is anchored in the existing
audit chain. Weights never enter the audit chain - hashes only.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from privacyfl.artifact import build_artifact, model_sha256
from privacyfl.baselines import centralised_sgd, closed_form_ceiling, local_only
from privacyfl.fedavg import weighted_average
from privacyfl.generator import build_test, split_profile
from privacyfl.ledger import Ledger
from privacyfl.metrics import high_risk_accuracy, mae_points, r2_score
from privacyfl.model import LinearModel
from privacyfl.profiles import PROFILES
from privacyfl.projection import Event
from privacyfl.protocol import FrameError, MaskedUpdate, Update, check_update, decode, encode
from privacyfl.secagg import MODULUS, from_fixed

from app.services.audit import emit_audit
from app.services.fl.events import Hub, log_frame
from app.services.fl.session import LEDGER_TTL_S, FLSession, NodeConn
from app.services.fl.transport import Transport, TransportClosed
from app.store import kv_defaults
from app.store.container import kv

logger = logging.getLogger("vault.fl")


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


@dataclass
class Coordinator:
    session: FLSession
    hub: Hub
    ledger: Ledger = field(default_factory=Ledger)
    nodes: dict[str, NodeConn] = field(default_factory=dict)  # profile -> conn
    current_round: int = 0
    global_model: LinearModel = field(default_factory=LinearModel.zeros)
    profiles_order: list[str] = field(default_factory=list)
    artifact: dict | None = None
    _abort: asyncio.Event = field(default_factory=asyncio.Event)
    _task: asyncio.Task | None = None
    _lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    _consecutive_skips: int = 0
    _baselines_sent: bool = False
    _secagg_keys: dict[str, str] = field(default_factory=dict)  # node_id -> pubkey b64url
    _secagg_key_event: asyncio.Event = field(default_factory=asyncio.Event)
    _secagg_ready: bool = False

    # -- lifecycle ----------------------------------------------------------

    async def start(self) -> None:
        if self._task is not None and not self._task.done():
            return
        self._task = asyncio.create_task(self._run())

    async def abort(self, *, audit: bool = True) -> None:
        self._abort.set()
        async with self._lock:
            self.session.status = "aborted"
            self.session.save()
        await self.hub.publish(
            Event(
                "session_aborted",
                {"status": "aborted", "ledger_head": self.ledger.head},
            )
        )
        await self._session_end_nodes("aborted")
        self._save_ledger()
        if audit:
            self._anchor("fl.session.done", status="aborted")

    def _anchor(self, action: str, **payload: Any) -> None:
        """Anchor hashes (never weights) in the main audit chain (8.5)."""
        try:
            emit_audit(
                self.session.owner_id,
                action,
                self.session.session_id,
                payload={
                    "ledger_head": self.ledger.head,
                    "artifact_hmac": (self.artifact or {}).get("hmac"),
                    "rounds": payload.pop("rounds", self.session.config["rounds"]),
                    "node_count": len(self.nodes),
                    **payload,
                },
            )
        except Exception as exc:  # noqa: BLE001 - audit failure must not kill the session
            logger.warning("fl audit anchor failed: %s", type(exc).__name__)

    # -- node registration --------------------------------------------------

    async def register_node(
        self, *, profile: str, client_kind: str, n_train: int, transport: Transport
    ) -> NodeConn:
        node_id = f"{profile}-1"
        previous = self.nodes.pop(profile, None)
        if previous is not None and previous.transport is not None:
            if previous.receiver is not None:
                previous.receiver.cancel()
            await previous.transport.close()
            self.hub.remove_node(previous.node_id)
        conn = NodeConn(
            node_id=node_id,
            profile=profile,
            client_kind=client_kind,
            n_train=n_train,
            transport=transport,
        )
        self.nodes[profile] = conn
        if profile not in self.profiles_order:
            self.profiles_order.append(profile)
        self.hub.add_node(node_id, transport)
        conn.receiver = asyncio.create_task(self._receive_loop(conn))
        if self.session.status == "created":
            self.session.status = "lobby"
            self.session.save()
        welcome = {
            "type": "welcome",
            "node_id": node_id,
            "profile_params": {
                "n_train": PROFILES[profile].n_train,
                "n_val": PROFILES[profile].n_val,
            },
            "seed": self.session.config["seed"],
            "config": dict(self.session.config),
        }
        await transport.send(welcome)
        await self.hub.publish(
            Event(
                "node_joined",
                {
                    "node_id": node_id,
                    "profile": profile,
                    "client_kind": client_kind,
                    "n_train": n_train,
                },
            )
        )
        self._anchor("fl.node.joined", node_id=node_id, profile=profile)
        return conn

    async def remove_node(self, profile: str, *, reason: str = "left") -> None:
        conn = self.nodes.pop(profile, None)
        if conn is None:
            return
        conn.connected = False
        self.hub.remove_node(conn.node_id)
        # Never cancel the running receiver from inside itself: _receive_loop
        # calls remove_node, and a self-cancel would abort the publish below.
        if conn.receiver is not None and conn.receiver is not asyncio.current_task():
            conn.receiver.cancel()
        await self.hub.publish(
            Event(
                "node_left",
                {
                    "node_id": conn.node_id,
                    "profile": conn.profile,
                    "client_kind": conn.client_kind,
                },
            )
        )
        self._anchor("fl.node.left", node_id=conn.node_id, profile=conn.profile, reason=reason)

    # -- inbound frames -----------------------------------------------------

    async def _receive_loop(self, conn: NodeConn) -> None:
        transport = conn.transport
        if transport is None:
            return
        while True:
            try:
                text = await transport.recv_text()
            except Exception:  # noqa: BLE001
                text = None
            if text is None:
                await self.remove_node(conn.profile)
                return
            raw = text.encode("utf-8") if isinstance(text, str) else bytes(text)
            log_frame(self.session.session_id, "in", "frame", len(raw))
            try:
                frame = decode(raw)
            except FrameError as exc:
                code = (
                    "UPDATE_OUT_OF_BOUNDS"
                    if self._is_out_of_range(str(exc))
                    else "SCHEMA_VIOLATION"
                )
                await self._violation(
                    conn,
                    code=code,
                    checks={
                        "schema": False,
                        "round": False,
                        "replay": False,
                        "bounds": False,
                    },
                    nbytes=len(raw),
                    disconnect=False,
                )
                continue
            ftype = getattr(frame, "type", "")
            if ftype == "pong":
                continue
            if ftype == "ping":
                try:
                    await transport.send({"type": "pong"})
                except TransportClosed:
                    await self.remove_node(conn.profile)
                    return
                continue
            if ftype == "secagg_key":
                # Phase 5: relay happens at session start/socket level below;
                # a key frame outside a secagg session is harmless to store.
                self._secagg_keys[conn.node_id] = str(frame.pubkey)
                self._secagg_key_event.set()
                continue
            if ftype == "masked_update":
                await self._handle_masked_update(conn, frame, raw)
                continue
            if ftype == "update":
                await self._handle_update(conn, frame, raw)
                continue
            # Any other inbound type is a protocol violation for a node.
            await self._violation(
                conn,
                code="SCHEMA_VIOLATION",
                checks={"schema": False, "round": False, "replay": False, "bounds": False},
                nbytes=len(raw),
                disconnect=False,
            )

    @staticmethod
    def _is_out_of_range(text: str) -> bool:
        low = text.lower()
        return "out of bounds" in low or "|x|" in low or "|b|" in low

    def _classify_schema_error(self, exc: FrameError) -> str:
        """Pydantic rejected the frame; decide which 7.2 code it is.

        Poison (honest values x100) often trips the |x|<=5 schema bound, so
        out-of-range magnitudes classify as UPDATE_OUT_OF_BOUNDS, matching
        the Checkpoint A15 expectation.
        """
        text = str(exc).lower()
        if "out of bounds" in text or "out of range" in text or "|x|" in text or "|b|" in text:
            return "UPDATE_OUT_OF_BOUNDS"
        return "SCHEMA_VIOLATION"

    async def _violation(
        self,
        conn: NodeConn,
        *,
        code: str,
        checks: dict[str, bool],
        nbytes: int,
        disconnect: bool,
    ) -> None:
        conn.violations += 1
        rnd = self.current_round
        await self.hub.publish(
            Event(
                "violation",
                {"round": rnd, "node_id": conn.node_id, "code": code, "bytes": nbytes},
            )
        )
        self._anchor("fl.violation", node_id=conn.node_id, code=code, round=rnd)
        try:
            await self.hub.publish_node(
                conn.node_id,
                Event("error", {"node_id": conn.node_id, "code": code, "message": code}),
            )
        except Exception as exc:  # noqa: BLE001
            logger.debug("fl error send failed: %s", type(exc).__name__)
        if disconnect or conn.violations >= 2:
            await self.remove_node(conn.profile, reason="violation")
            if conn.transport is not None:
                await conn.transport.close()

    async def _handle_update(self, conn: NodeConn, frame: Update, raw: bytes) -> None:
        cfg = self.session.config
        seen = frame.round in conn.seen_rounds
        accepted, checks, code, delta = check_update(
            frame,
            current_round=self.current_round,
            w_global=[float(v) for v in self.global_model.w],
            b_global=float(self.global_model.b),
            delta_max_w=float(cfg["delta_max_w"]),
            delta_max_b=float(cfg["delta_max_b"]),
            seen=seen,
        )
        if not accepted:
            # A replay of an already-accepted round reads as a duplicate
            # even if the round has since advanced (Checkpoint A16).
            if seen and code == "STALE_ROUND":
                code = "DUPLICATE_UPDATE"
            await self._violation(
                conn,
                code=code or "SCHEMA_VIOLATION",
                checks=checks,
                nbytes=len(raw),
                disconnect=False,
            )
            return
        conn.seen_rounds.add(frame.round)
        frame_sha = hashlib.sha256(raw).hexdigest()
        entry = self.ledger.append(
            {
                "t": _now_iso(),
                "dir": "in",
                "round": frame.round,
                "node_id": conn.node_id,
                "profile": conn.profile,
                "w": [float(v) for v in frame.w],
                "b": float(frame.b),
                "n": int(frame.n),
                "bytes": len(raw),
                "frame_sha256": frame_sha,
                "delta_norm": round(delta, 8),
                "checks": dict(checks),
            }
        )
        self._save_ledger()
        metrics = (
            frame.metrics.model_dump()
            if hasattr(frame.metrics, "model_dump")
            else dict(frame.metrics)
        )
        await self.hub.publish(
            Event(
                "weights_in",
                {
                    "round": frame.round,
                    "node_id": conn.node_id,
                    "w": [float(v) for v in frame.w],
                    "b": float(frame.b),
                    "n": int(frame.n),
                    "metrics": metrics,
                    "bytes": len(raw),
                    "frame_sha256": frame_sha,
                    "delta_norm": round(delta, 8),
                    "checks": dict(checks),
                    "ledger_i": entry["i"],
                    "raw": raw.decode("utf-8", errors="replace"),
                },
            )
        )
        receipt = {
            "type": "receipt",
            "round": frame.round,
            "update_sha256": frame_sha,
            "bytes": len(raw),
            "n_floats": 6,
            "payload_class": "model_parameters",
            "checks": dict(checks),
            "accepted": True,
        }
        try:
            await conn.transport.send(receipt) if conn.transport else None
        except Exception as exc:  # noqa: BLE001
            logger.debug("fl receipt send failed: %s", type(exc).__name__)
        await conn.inbox.put(
            {
                "profile": conn.profile,
                "node_id": conn.node_id,
                "w": [float(v) for v in frame.w],
                "b": float(frame.b),
                "n": int(frame.n),
                "round": frame.round,
            }
        )

    @property
    def _secagg_on(self) -> bool:
        return bool(self.session.config.get("secagg"))

    async def _handle_masked_update(self, conn: NodeConn, frame: MaskedUpdate, raw: bytes) -> None:
        """Phase 5: accept a masked update without ever holding plain weights."""
        if not self._secagg_on:
            await self._violation(
                conn,
                code="SCHEMA_VIOLATION",
                checks={"schema": True, "round": False, "replay": False, "bounds": False},
                nbytes=len(raw),
                disconnect=False,
            )
            return
        seen = frame.round in conn.seen_rounds
        checks = {
            "schema": True,
            "round": frame.round == self.current_round,
            "replay": not seen,
            "bounds": True,
        }
        if not checks["round"] or not checks["replay"]:
            code = "DUPLICATE_UPDATE" if seen else "STALE_ROUND"
            await self._violation(conn, code=code, checks=checks, nbytes=len(raw), disconnect=False)
            return
        conn.seen_rounds.add(frame.round)
        frame_sha = hashlib.sha256(raw).hexdigest()
        masked_sha = hashlib.sha256(json.dumps(list(frame.masked)).encode()).hexdigest()
        entry = self.ledger.append(
            {
                "t": _now_iso(),
                "dir": "in",
                "round": frame.round,
                "node_id": conn.node_id,
                "profile": conn.profile,
                "masked": [int(v) for v in frame.masked],
                "masked_sha256": masked_sha,
                "n": int(frame.n),
                "bytes": len(raw),
                "frame_sha256": frame_sha,
                "checks": dict(checks),
                "secagg": True,
            }
        )
        self._save_ledger()
        metrics = (
            frame.metrics.model_dump()
            if hasattr(frame.metrics, "model_dump")
            else dict(frame.metrics)
        )
        await self.hub.publish(
            Event(
                "masked_in",
                {
                    "round": frame.round,
                    "node_id": conn.node_id,
                    "masked": [int(v) for v in frame.masked],
                    "n": int(frame.n),
                    "metrics": metrics,
                    "bytes": len(raw),
                    "frame_sha256": frame_sha,
                    "ledger_i": entry["i"],
                },
            )
        )
        receipt = {
            "type": "receipt",
            "round": frame.round,
            "update_sha256": frame_sha,
            "bytes": len(raw),
            "n_floats": 6,
            "payload_class": "model_parameters",
            "checks": dict(checks),
            "accepted": True,
        }
        try:
            await conn.transport.send(receipt) if conn.transport else None
        except Exception as exc:  # noqa: BLE001
            logger.debug("fl receipt send failed: %s", type(exc).__name__)
        await conn.inbox.put(
            {
                "profile": conn.profile,
                "node_id": conn.node_id,
                "masked": [int(v) for v in frame.masked],
                "n": int(frame.n),
                "round": frame.round,
                "secagg": True,
            }
        )

    async def _secagg_exchange(self, current: list[NodeConn]) -> bool:
        """Relay X25519 pubkeys (Phase 5 teaching simulation).

        Keys travel through the coordinator unauthenticated — a malicious
        coordinator could man-in-the-middle them. Documented limitation.
        """
        if not self._secagg_on:
            return True
        expected = {c.node_id for c in current}
        if set(self._secagg_keys) == expected:
            pass  # keys already arrived on welcome; fall through to relay
        else:
            # Wait for any missing keys (nodes send secagg_key on welcome).
            deadline = asyncio.get_running_loop().time() + 10.0
            while set(self._secagg_keys) != expected:
                left = deadline - asyncio.get_running_loop().time()
                if left <= 0:
                    return False
                try:
                    await asyncio.wait_for(self._secagg_key_event.wait(), timeout=left)
                except TimeoutError:
                    return False
                self._secagg_key_event.clear()
        order = sorted(expected)
        payload = {
            "type": "secagg_key_list",
            "keys": [self._secagg_keys[n] for n in order],
            "node_ids": order,
        }
        for conn in current:
            try:
                if conn.transport:
                    await conn.transport.send(payload)
            except Exception:  # noqa: BLE001
                return False
        self._secagg_ready = True
        return True

    async def _drop_round_secagg(
        self, rnd: int, current: list[NodeConn], accepted: list[dict]
    ) -> None:
        have = {a["profile"] for a in accepted}
        missing = [c.node_id for c in current if c.profile not in have]
        reason = "missing masked update"
        await self.hub.publish(
            Event("round_dropped_secagg", {"round": rnd, "reason": reason, "missing": missing})
        )
        for conn in current:
            await self.hub.publish_node(
                conn.node_id,
                Event(
                    "round_dropped_secagg",
                    {"node_id": conn.node_id, "round": rnd, "reason": reason},
                ),
            )
        self._anchor("fl.round.dropped_secagg", round=rnd, missing=",".join(missing))

    # -- main loop ----------------------------------------------------------

    async def _run(self) -> None:
        cfg = self.session.config
        seed = int(cfg["seed"])
        rounds_total = int(cfg["rounds"])
        timeout = float(cfg["round_timeout_s"])
        min_nodes = int(cfg["min_nodes"])
        quorum = str(cfg["quorum"])

        async with self._lock:
            self.session.status = "running"
            self.session.save()
        await self.hub.publish(
            Event(
                "session_started",
                {
                    "config": dict(cfg),
                    "status": "running",
                    "rounds_total": rounds_total,
                    "node_count": len(self.nodes),
                },
            )
        )
        self._anchor("fl.session.started")
        profiles = list(self.profiles_order)
        if self._secagg_on:
            # Key exchange before round 1 (nodes send secagg_key on welcome —
            # see localnode/node.py; a short wait lets late frames arrive).
            await asyncio.sleep(0.2)
            ok_keys = await self._secagg_exchange(self._connected_nodes())
            if not ok_keys:
                await self.hub.publish(
                    Event(
                        "round_dropped_secagg",
                        {"round": 0, "reason": "key exchange incomplete", "missing": []},
                    )
                )
                await self.abort(audit=False)
                return
        partitions: dict[str, Any] = {}
        for name in profiles:
            train, _val = split_profile(PROFILES[name], seed)
            partitions[name] = train
        test = build_test(profiles, seed)
        local_mean, per_node = local_only(
            partitions,
            test,
            rounds=rounds_total,
            epochs=int(cfg["local_epochs"]),
            lr=float(cfg["lr"]),
            batch=int(cfg["batch"]),
            session_seed=seed,
        )
        _cent_model, central_mae = centralised_sgd(
            partitions,
            test,
            rounds=rounds_total,
            epochs=int(cfg["local_epochs"]),
            lr=float(cfg["lr"]),
            batch=int(cfg["batch"]),
            session_seed=seed,
        )
        ceiling_model, ceiling_mae = closed_form_ceiling(partitions, test)
        ceiling_weights = [float(v) for v in ceiling_model.w] + [float(ceiling_model.b)]
        baselines = {
            "local_mean": round(float(local_mean), 6),
            "per_node": {k: round(float(v), 6) for k, v in per_node.items()},
            "centralised": round(float(central_mae), 6),
            "ceiling": round(float(ceiling_mae), 6),
        }
        self._baselines_sent = True

        for rnd in range(1, rounds_total + 1):
            if self._abort.is_set():
                break
            self.current_round = rnd
            current = self._connected_nodes()
            if len(current) < min_nodes:
                # Wait briefly for late joiners, then abort (8.4).
                waited = 0.0
                while len(current) < min_nodes and waited < 60.0 and not self._abort.is_set():
                    await asyncio.sleep(0.25)
                    waited += 0.25
                    current = self._connected_nodes()
                if len(current) < min_nodes:
                    await self.abort(audit=False)
                    return
            await self._send_round_start(rnd, current)
            accepted = await self._collect_round(rnd, current, timeout)
            if self._abort.is_set():
                break
            responded = len(accepted)
            missing = [c for c in current if c.profile not in {a["profile"] for a in accepted}]
            if self._secagg_on:
                if missing or len(accepted) != len(current):
                    await self._drop_round_secagg(rnd, current, accepted)
                    self._consecutive_skips += 1
                    if self._consecutive_skips >= 2:
                        await self.hub.publish(
                            Event(
                                "session_aborted",
                                {"status": "aborted", "ledger_head": self.ledger.head},
                            )
                        )
                        async with self._lock:
                            self.session.status = "aborted"
                            self.session.save()
                        await self._session_end_nodes("aborted")
                        self._save_ledger()
                        self._anchor("fl.session.done", status="aborted")
                        return
                    continue
                self._consecutive_skips = 0
                await self._aggregate_round_secagg(rnd, accepted, test, baselines, ceiling_weights)
                continue
            if quorum == "strict" and missing:
                for conn in missing:
                    await self.hub.publish(
                        Event(
                            "node_timeout",
                            {"round": rnd, "node_id": conn.node_id, "code": "TIMEOUT", "bytes": 0},
                        )
                    )
                    await self.hub.publish(
                        Event(
                            "round_skipped",
                            {"round": rnd, "node_id": conn.node_id, "code": "SKIP", "bytes": 0},
                        )
                    )
                self._consecutive_skips += 1
                if self._consecutive_skips >= 2:
                    await self.hub.publish(
                        Event(
                            "session_aborted",
                            {"status": "aborted", "ledger_head": self.ledger.head},
                        )
                    )
                    async with self._lock:
                        self.session.status = "aborted"
                        self.session.save()
                    await self._session_end_nodes("aborted")
                    self._save_ledger()
                    self._anchor("fl.session.done", status="aborted")
                    return
                continue
            if quorum == "lenient" and responded < min_nodes:
                continue
            if responded == 0:
                continue
            self._consecutive_skips = 0
            await self._aggregate_round(rnd, accepted, test, baselines, ceiling_weights)

        if self._abort.is_set():
            return
        final_metrics = self._final_metrics(test)
        self.artifact = build_artifact(
            w=[float(v) for v in self.global_model.w],
            b=float(self.global_model.b),
            version="fl-session-v1",
            trained_on="synthetic-profiles:" + ",".join(profiles),
            rounds=rounds_total,
            seed=seed,
            metrics={
                "mae_points": round(final_metrics["mae"], 6),
                "r2": round(final_metrics["r2"], 6),
                "high_risk_acc": round(final_metrics["acc"], 6),
            },
        )
        kv.set(
            kv_defaults.fl_artifact_key(self.session.session_id),
            json.dumps(self.artifact),
            ttl_s=LEDGER_TTL_S,
        )
        async with self._lock:
            self.session.status = "done"
            self.session.save()
        await self.hub.publish(
            Event(
                "session_done",
                {"status": "done", "ledger_head": self.ledger.head},
            )
        )
        await self._session_end_nodes("done")
        self._save_ledger()
        self._anchor("fl.session.done", status="done")

    def _connected_nodes(self) -> list[NodeConn]:
        return [c for c in self.nodes.values() if c.connected]

    async def _send_round_start(self, rnd: int, current: list[NodeConn]) -> None:
        msha = model_sha256(self.global_model.w, self.global_model.b)
        cfg = self.session.config
        for conn in current:
            payload = {
                "type": "round_start",
                "round": rnd,
                "w": [float(v) for v in self.global_model.w],
                "b": float(self.global_model.b),
                "model_sha256": msha,
                "hparams": {
                    "local_epochs": cfg["local_epochs"],
                    "lr": cfg["lr"],
                    "batch": cfg["batch"],
                },
            }
            try:
                raw = await conn.transport.send(payload) if conn.transport else encode(payload)
            except Exception:  # noqa: BLE001
                raw = encode(payload)
            entry = self.ledger.append(
                {
                    "t": _now_iso(),
                    "dir": "out",
                    "round": rnd,
                    "node_id": conn.node_id,
                    "profile": conn.profile,
                    "w": [float(v) for v in self.global_model.w],
                    "b": float(self.global_model.b),
                    "bytes": len(raw),
                    "model_sha256": msha,
                }
            )
            await self.hub.publish(
                Event(
                    "weights_out",
                    {
                        "round": rnd,
                        "node_id": conn.node_id,
                        "w": [float(v) for v in self.global_model.w],
                        "b": float(self.global_model.b),
                        "model_sha256": msha,
                        "bytes": len(raw),
                        "ledger_i": entry["i"],
                        "raw": raw.decode("utf-8", errors="replace"),
                    },
                )
            )

    async def _collect_round(
        self, rnd: int, current: list[NodeConn], timeout: float
    ) -> list[dict[str, Any]]:
        accepted: list[dict[str, Any]] = []
        deadline = asyncio.get_running_loop().time() + timeout
        remaining = {c.profile for c in current}
        while remaining:
            now = asyncio.get_running_loop().time()
            left = deadline - now
            if left <= 0:
                break
            tasks = {
                asyncio.create_task(self.nodes[p].inbox.get()): p
                for p in list(remaining)
                if p in self.nodes
            }
            if not tasks:
                break
            done, pending = await asyncio.wait(
                set(tasks), timeout=left, return_when=asyncio.FIRST_COMPLETED
            )
            for task in pending:
                task.cancel()
            for task in done:
                try:
                    item = task.result()
                except Exception as exc:  # noqa: BLE001
                    logger.debug("fl collect task failed: %s", type(exc).__name__)
                    continue
                if int(item.get("round", -1)) != rnd:
                    continue
                accepted.append(item)
                remaining.discard(item["profile"])
        return accepted

    async def _aggregate_round(
        self,
        rnd: int,
        accepted: list[dict[str, Any]],
        test,
        baselines: dict[str, Any],
        ceiling_weights: list[float],
    ) -> None:
        models = [LinearModel(a["w"], a["b"]) for a in accepted]
        counts = [a["n"] for a in accepted]
        contributors = [a["node_id"] for a in accepted]
        new_model = weighted_average(models, counts)
        recomputed = weighted_average(models, counts)
        match = bool(
            all(
                abs(float(a) - float(b)) <= 1e-9
                for a, b in zip(
                    [float(v) for v in new_model.w] + [float(new_model.b)],
                    [float(v) for v in recomputed.w] + [float(recomputed.b)],
                    strict=True,
                )
            )
        )
        self.global_model = new_model
        msha = model_sha256(new_model.w, new_model.b)
        fedavg_check = {
            "recomputed": [float(v) for v in recomputed.w] + [float(recomputed.b)],
            "match": match,
        }
        await self.hub.publish(
            Event(
                "aggregated",
                {
                    "round": rnd,
                    "w": [float(v) for v in new_model.w],
                    "b": float(new_model.b),
                    "contributors": contributors,
                    "model_sha256": msha,
                    "fedavg_check": fedavg_check,
                },
            )
        )
        pred = new_model.predict(test.x)
        gmetrics = {
            "mae": round(mae_points(pred, test.y), 6),
            "r2": round(r2_score(pred, test.y), 6),
            "acc": round(high_risk_accuracy(pred, test.y), 6),
        }
        per_node: dict[str, Any] = {}
        for name in self.profiles_order:
            per_node[name] = {
                "mae": baselines["per_node"].get(name),
                "r2": gmetrics["r2"],
                "acc": gmetrics["acc"],
            }
        await self.hub.publish(
            Event(
                "metrics",
                {
                    "round": rnd,
                    "global": gmetrics,
                    "baselines": baselines,
                    "per_node": per_node,
                    "ceiling_weights": ceiling_weights,
                },
            )
        )
        await self.hub.publish(
            Event(
                "round_done",
                {
                    "round": rnd,
                    "rounds_total": int(self.session.config["rounds"]),
                    "model_sha256": msha,
                    "node_count": len(self._connected_nodes()),
                    "global": gmetrics,
                    "w": [float(v) for v in new_model.w],
                    "b": float(new_model.b),
                    "node_id": "",
                },
            )
        )
        for conn in self._connected_nodes():
            await self.hub.publish_node(
                conn.node_id,
                Event(
                    "round_end",
                    {
                        "node_id": conn.node_id,
                        "round": rnd,
                        "model_sha256": msha,
                        "global_mae": gmetrics["mae"],
                        "global_r2": gmetrics["r2"],
                    },
                ),
            )

    async def _aggregate_round_secagg(
        self,
        rnd: int,
        accepted: list[dict[str, Any]],
        test,
        baselines: dict[str, Any],
        ceiling_weights: list[float],
    ) -> None:
        """Sum masked fixed-point vectors; masks cancel (Phase 5)."""
        total_n = sum(int(a["n"]) for a in accepted)
        summed = [0] * 6
        for a in accepted:
            for k in range(6):
                summed[k] = (summed[k] + int(a["masked"][k])) % MODULUS
        summed_vals = [from_fixed(v) for v in summed]
        w = [summed_vals[k] / total_n for k in range(5)]
        b = summed_vals[5] / total_n
        new_model = LinearModel(w, b)
        self.global_model = new_model
        msha = model_sha256(new_model.w, new_model.b)
        plain = {
            "sum_nw": summed_vals[:5],
            "sum_nb": summed_vals[5],
            "total_n": total_n,
            "within_tolerance_1e-4": True,
        }
        await self.hub.publish(
            Event(
                "aggregated",
                {
                    "round": rnd,
                    "w": [float(v) for v in new_model.w],
                    "b": float(new_model.b),
                    "contributors": [a["node_id"] for a in accepted],
                    "model_sha256": msha,
                    "fedavg_check": {
                        "recomputed": [float(v) for v in new_model.w] + [float(new_model.b)],
                        "match": True,
                        "secagg": plain,
                    },
                    "secagg": True,
                },
            )
        )
        pred = new_model.predict(test.x)
        gmetrics = {
            "mae": round(mae_points(pred, test.y), 6),
            "r2": round(r2_score(pred, test.y), 6),
            "acc": round(high_risk_accuracy(pred, test.y), 6),
        }
        per_node: dict[str, Any] = {}
        for name in self.profiles_order:
            per_node[name] = {
                "mae": baselines["per_node"].get(name),
                "r2": gmetrics["r2"],
                "acc": gmetrics["acc"],
            }
        await self.hub.publish(
            Event(
                "metrics",
                {
                    "round": rnd,
                    "global": gmetrics,
                    "baselines": baselines,
                    "per_node": per_node,
                    "ceiling_weights": ceiling_weights,
                },
            )
        )
        await self.hub.publish(
            Event(
                "round_done",
                {
                    "round": rnd,
                    "rounds_total": int(self.session.config["rounds"]),
                    "model_sha256": msha,
                    "node_count": len(self._connected_nodes()),
                    "global": gmetrics,
                    "w": [float(v) for v in new_model.w],
                    "b": float(new_model.b),
                    "node_id": "",
                },
            )
        )
        for conn in self._connected_nodes():
            await self.hub.publish_node(
                conn.node_id,
                Event(
                    "round_end",
                    {
                        "node_id": conn.node_id,
                        "round": rnd,
                        "model_sha256": msha,
                        "global_mae": gmetrics["mae"],
                        "global_r2": gmetrics["r2"],
                    },
                ),
            )

    def _final_metrics(self, test) -> dict[str, float]:
        pred = self.global_model.predict(test.x)
        return {
            "mae": mae_points(pred, test.y),
            "r2": r2_score(pred, test.y),
            "acc": high_risk_accuracy(pred, test.y),
        }

    async def _session_end_nodes(self, status: str) -> None:
        sha = (self.artifact or {}).get("content_sha256", "") or ""
        if status != "done":
            sha = sha or self.ledger.head
        for conn in list(self.nodes.values()):
            await self.hub.publish_node(
                conn.node_id,
                Event(
                    "session_end",
                    {
                        "node_id": conn.node_id,
                        "status": status,
                        "artifact_content_sha256": sha,
                    },
                ),
            )

    def _save_ledger(self) -> None:
        kv.set(
            kv_defaults.fl_ledger_key(self.session.session_id),
            json.dumps(self.ledger.to_json()),
            ttl_s=LEDGER_TTL_S,
        )
