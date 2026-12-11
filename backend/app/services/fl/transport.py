"""Transport abstraction for FL channels (FL_ARCHITECTURE 9).

The coordinator never knows which kind of node it talks to: WebSocket,
in-process, or (Phase 4) a browser page. Every frame passes through
``privacyfl.protocol.encode``/``decode`` before it crosses.
"""
from __future__ import annotations

import asyncio
import logging
from abc import ABC, abstractmethod

from privacyfl.protocol import FrameError, decode, encode

logger = logging.getLogger("vault.fl")


class TransportClosedError(Exception):
    """Raised when a transport is closed and can no longer deliver."""


# Back-compat alias for older imports inside this package.
TransportClosed = TransportClosedError


class Transport(ABC):
    @abstractmethod
    async def send(self, message: dict) -> bytes:
        """Encode ``message`` with the wire codec and deliver it. Returns the
        exact frame bytes sent (nodes hash-check their own receipts)."""

    @abstractmethod
    async def recv_text(self) -> str | None:
        """Return the next inbound text frame, or ``None`` when closed."""

    @abstractmethod
    async def close(self) -> None:
        """Close the transport. Idempotent."""

    async def recv_decoded(self):
        """Receive and decode the next frame; bad frames raise FrameError."""
        text = await self.recv_text()
        if text is None:
            return None
        return decode(text)


class WebSocketTransport(Transport):
    """Starlette WebSocket adapter. The caller owns accept/close policy."""

    def __init__(self, websocket) -> None:
        self._ws = websocket

    async def send(self, message: dict) -> bytes:
        raw = encode(message)
        await self._ws.send_text(raw.decode("utf-8"))
        return raw

    async def recv_text(self) -> str | None:
        try:
            return await self._ws.receive_text()
        except Exception:  # noqa: BLE001 - any disconnect reads as closed
            return None

    async def close(self) -> None:
        try:
            await self._ws.close()
        except Exception as exc:  # noqa: BLE001
            logger.debug("fl ws close failed: %s", type(exc).__name__)


class InProcTransport(Transport):
    """In-process pair: two endpoints linked by queues.

    ``InProcTransport.pair()`` returns (client, server). The coordinator
    holds the server end; an in-process node (or a test) holds the client
    end. Frames still pass through the wire codec on the way through.
    Closing one end delivers EOF (``None``) to the peer.
    """

    def __init__(self) -> None:
        self._inbox: asyncio.Queue[str | None] = asyncio.Queue()
        self._outbox: asyncio.Queue[str | None] | None = None
        self._closed = False

    @classmethod
    def pair(cls) -> tuple[InProcTransport, InProcTransport]:
        a, b = cls(), cls()
        a._outbox = b._inbox
        b._outbox = a._inbox
        return a, b

    async def send(self, message: dict) -> bytes:
        if self._closed or self._outbox is None:
            raise TransportClosedError("transport closed")
        raw = encode(message)
        await self._outbox.put(raw.decode("utf-8"))
        return raw

    async def send_raw(self, text: str) -> None:
        """Send an unvalidated frame (test/rogue use only)."""
        if self._closed or self._outbox is None:
            raise TransportClosedError("transport closed")
        await self._outbox.put(text)

    async def recv_text(self) -> str | None:
        if self._closed and self._inbox.empty():
            return None
        item = await self._inbox.get()
        return item

    async def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        if self._outbox is not None:
            await self._outbox.put(None)

    def drain(self) -> list[str]:
        """Non-blocking drain of queued frames (test introspection)."""
        out: list[str] = []
        while True:
            try:
                item = self._inbox.get_nowait()
            except asyncio.QueueEmpty:
                return out
            if item is not None:
                out.append(item)


class ScriptedTransport(Transport):
    """Feeds fixed inbound frames and records outbound ones (tests)."""

    def __init__(self, inbound: list[str] | None = None) -> None:
        self._inbound: list[str] = list(inbound or [])
        self.sent: list[tuple[dict, bytes]] = []
        self.closed = False

    async def send(self, message: dict) -> bytes:
        if self.closed:
            raise TransportClosedError("transport closed")
        raw = encode(message)
        self.sent.append((message, raw))
        return raw

    async def recv_text(self) -> str | None:
        if self._inbound:
            return self._inbound.pop(0)
        return None

    async def close(self) -> None:
        self.closed = True


__all__ = [
    "FrameError",
    "InProcTransport",
    "ScriptedTransport",
    "Transport",
    "TransportClosed",
    "TransportClosedError",
    "WebSocketTransport",
]
