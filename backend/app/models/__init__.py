"""Phase-0 models registry. Full ARCH section 11 tables land in T1.1 (Alembic)."""
from __future__ import annotations

from app.core.db import Base  # re-exported so init_memory_db picks up models
from app.models.health import HealthPing

__all__ = ["Base", "HealthPing"]
