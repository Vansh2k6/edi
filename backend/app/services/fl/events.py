"""Event fan-out with server-side projection (FL_ARCHITECTURE 3.3, 10.1).

One internal ``Event`` fans out to three channels. Each channel sees ONLY
what its allow-list projection function (``privacyfl.projection``) builds:

- admin:  full event (weights, ids, n, raw frames, baselines) - head PC only
- node:   this node's own messages only (welcome/round_start/receipt/...)
- public: round summaries only (no w, b, n, node_id, profile, raw)

There is no code path that sends a raw internal event to any socket.

Admin/public subscribers are plain async text senders (their WebSocket
envelopes ``{seq, t, type, data}`` are not wire-protocol messages). Node
subscribers are ``Transport`` objects, so every node-bound frame passes
through ``privacyfl.protocol.encode``.
"""
from __future__ import annotations

import asyncio
import json
import logging
from collections import deque
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from privacyfl.projection import Event, project_admin, project_node, project_public

from app.services.fl.transport import Transport, TransportClosed

logger = logging.getLogger("vault.fl")

RING_SIZE = 500
TextSender = Callable[[str], Awaitable[None]]


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def log_frame(session_id: str, direction: str, frame_type: str, size: int) -> None:
    """Log frame type/size/direction/session only - never bodies (7.2.8)."""
    logger.info(
        "fl frame session=%s dir=%s type=%s bytes=%d",
        session_id[:12],
        direction,
        frame_type,
        size,
    )


class Hub:
    """Per-session event hub: ring buffer (500) with ``since`` replay."""

    def __init__(self, session_id: str) -> None:
        self.session_id = session_id
        # Ring holds projected admin envelopes so replay is safe by construction.
        self._ring: deque[dict[str, Any]] = deque(maxlen=RING_SIZE)
        self._seq = 0
        self._lock = asyncio.Lock()
        self._admins: set[TextSender] = set()
        self._publics: set[TextSender] = set()
        self._nodes: dict[str, Transport] = {}  # node_id -> transport

    # -- subscriptions ------------------------------------------------------

    def add_admin(self, sender: TextSender) -> None:
        self._admins.add(sender)

    def remove_admin(self, sender: TextSender) -> None:
        self._admins.discard(sender)

    def add_public(self, sender: TextSender) -> None:
        self._publics.add(sender)

    def remove_public(self, sender: TextSender) -> None:
        self._publics.discard(sender)

    def add_node(self, node_id: str, transport: Transport) -> None:
        self._nodes[node_id] = transport

    def remove_node(self, node_id: str) -> None:
        self._nodes.pop(node_id, None)

    def node_transport(self, node_id: str) -> Transport | None:
        return self._nodes.get(node_id)

    def socket_count(self) -> int:
        return len(self._admins) + len(self._publics) + len(self._nodes)

    @property
    def current_seq(self) -> int:
        return self._seq

    # -- publishing ---------------------------------------------------------

    async def publish(self, event: Event) -> None:
        """Fan one internal event out through each channel's projection."""
        async with self._lock:
            self._seq += 1
            seq = self._seq
        stamp = _now_iso()

        admin_view = project_admin(event)
        if admin_view is not None:
            frame = {
                "seq": seq,
                "t": stamp,
                "type": event.type,
                "data": {k: v for k, v in admin_view.items() if k != "type"},
            }
            self._ring.append(frame)
            await self._send_texts(list(self._admins), json.dumps(frame))

        public_view = project_public(event)
        if public_view is not None:
            frame = {
                "seq": seq,
                "t": stamp,
                "type": event.type,
                "data": {k: v for k, v in public_view.items() if k != "type"},
            }
            await self._send_texts(list(self._publics), json.dumps(frame))

        for node_id, transport in list(self._nodes.items()):
            node_view = project_node(event, node_id)
            if node_view is None:
                continue
            try:
                await transport.send(node_view)
            except TransportClosed:
                self.remove_node(node_id)
            except Exception:  # noqa: BLE001 - one dead node must not break fan-out
                self.remove_node(node_id)

    async def publish_node(self, node_id: str, event: Event) -> bool:
        """Send one event to one node through ``project_node``."""
        view = project_node(event, node_id)
        if view is None:
            return False
        transport = self._nodes.get(node_id)
        if transport is None:
            return False
        try:
            await transport.send(view)
            return True
        except Exception:  # noqa: BLE001 - dead node socket
            self.remove_node(node_id)
            return False

    async def _send_texts(self, senders: list[TextSender], text: str) -> None:
        for sender in senders:
            try:
                await sender(text)
            except Exception as exc:  # noqa: BLE001 - drop dead sockets quietly
                logger.debug("fl drop dead subscriber: %s", type(exc).__name__)

    # -- replay -------------------------------------------------------------

    def replay_since(self, since: int) -> list[str]:
        """Buffered admin envelopes (already projected) with seq > since."""
        return [
            json.dumps(item) for item in self._ring if int(item.get("seq", 0)) > since
        ]


__all__ = ["Hub", "TextSender", "log_frame"]
