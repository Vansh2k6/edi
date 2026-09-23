"""Tiny placeholder table proving the memory-DB path works. Replaced by T1.1 schema."""
from __future__ import annotations

import uuid

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class HealthPing(Base):
    __tablename__ = "health_ping"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    note: Mapped[str] = mapped_column(String(128), default="ok")
