"""Engine + loop-bridge plumbing for the Supabase (Postgres) store path.

Lives beside (not inside) the memory-mode `app.core.db`: that module stays
the SQLite/memory layer; this one speaks straight Postgres via DATABASE_URL.

The store Protocols are SYNCHRONOUS (FastAPI endpoints run sync in a
threadpool), so a private background event loop bridges sync calls to the
async SQLAlchemy engine. One loop per store bundle also serializes access,
which reproduces the in-memory mode's process-local semantics.
"""
from __future__ import annotations

import asyncio
import threading
from collections.abc import Callable, Coroutine
from typing import Any

from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.pool import StaticPool


def engine_kwargs_for(url: str) -> dict[str, Any]:
    """SQLite :memory: needs a shared single connection; Postgres defaults."""
    if url.startswith("sqlite"):
        return {"poolclass": StaticPool, "connect_args": {"check_same_thread": False}}
    return {
        # Bug-hunt B2: the Supabase pooler idles out pooled TCP connections
        # (observed live: WinError 1236 mid-request). pool_pre_ping alone
        # still races; recycling on a TTL far shorter than the pooler's idle
        # timeout plus statement-cache disables (pooler + pgbouncer compat)
        # keeps long-lived processes healthy.
        "pool_recycle": 120,
        "connect_args": {"statement_cache_size": 0, "prepared_statement_cache_size": 0},
    }


def build_engine(url: str) -> AsyncEngine:
    return create_async_engine(url, pool_pre_ping=True, **engine_kwargs_for(url))


class AsyncBridge:
    """Runs coroutines on a private background loop; sync callers block on the result."""

    # Transient pooled-connection failures worth exactly one transparent retry
    # (pool_pre_ping hands back a dead connection that was killed between
    # check-out and use; a fresh connection succeeds).
    _RETRYABLE = (
        "ConnectionAbortedError",
        "ConnectionResetError",
        "InterfaceError",
        "ConnectionDoesNotExistError",
    )

    def __init__(self) -> None:
        self._loop = asyncio.new_event_loop()
        self._thread = threading.Thread(
            target=self._loop.run_forever, name="supabase-store-loop", daemon=True
        )
        self._thread.start()

    def run(self, coro: Coroutine[Any, Any, Any], timeout: float = 30.0) -> Any:
        """Single-shot execution (startup DDL and friends)."""
        return asyncio.run_coroutine_threadsafe(coro, self._loop).result(timeout)

    def run_fn(self, factory: Callable[[], Coroutine[Any, Any, Any]], timeout: float = 30.0) -> Any:
        """Execute factory() with ONE transparent retry on transient pooled-
        connection failures (B2). The factory must produce a FRESH coroutine
        per attempt — a coroutine object cannot be awaited twice."""
        try:
            return asyncio.run_coroutine_threadsafe(factory(), self._loop).result(timeout)
        except Exception as e:  # noqa: BLE001 - classified below
            if type(e).__name__ in self._RETRYABLE:
                return asyncio.run_coroutine_threadsafe(factory(), self._loop).result(timeout)
            raise
