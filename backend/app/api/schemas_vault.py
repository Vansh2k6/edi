"""Vault request schemas (ARCHITECTURE §6.2)."""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

FORBID_EXTRA = ConfigDict(extra="forbid")

CATEGORIES = ("Identity", "Financial", "Medical", "Location", "Communication")


class ClassifyOverrideIn(BaseModel):
    model_config = FORBID_EXTRA

    user_category: str = Field(min_length=2, max_length=32)
