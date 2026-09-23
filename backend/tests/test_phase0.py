"""Phase-0 smoke tests: health envelope + memory-DB round trip (T0.5 AC)."""
from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.core.db import SessionLocal, init_memory_db
from app.main import create_app
from app.models.health import HealthPing


@pytest.mark.asyncio
async def test_health_envelope():
    app = create_app()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "success"
    assert body["error"] is None
    assert body["data"]["app"] == "privacy-vault"


@pytest.mark.asyncio
async def test_memory_db_round_trip():
    await init_memory_db()
    async with SessionLocal() as session:
        session.add(HealthPing(note="phase0"))
        await session.commit()
        rows = (await session.execute(select(HealthPing))).scalars().all()
    assert any(r.note == "phase0" for r in rows)


@pytest.mark.asyncio
async def test_no_plaintext_key_path_in_skeleton():
    """Guard: Phase-0 skeleton must not introduce any key-unwrap/decrypt path (AGENT I2)."""
    import pathlib

    src = pathlib.Path("app").rglob("*.py")
    banned = ("decrypt_kek", "unwrap_kek", "plaintext_kek", "private_key")
    hits = [str(p) for p in src if any(b in p.read_text() for b in banned)]
    assert hits == []
