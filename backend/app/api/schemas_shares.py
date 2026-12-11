"""Share request schemas (handbook §15.5).

The client mints `share_id` and computes `share_key_hash` from the Share Key
that never leaves the browser, so these models mostly enforce shape and
bounded sizes. Cross-field consistency (items exactly cover data_ids) is
checked in a model validator to keep the router free of duplicated rules.
"""
from __future__ import annotations

import base64
import binascii

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

FORBID_EXTRA = ConfigDict(extra="forbid")

SHARE_ID_PATTERN = r"^shr_[0-9a-f]{16}$"
DATA_ID_PATTERN = r"^dat_[0-9a-f]{16}$"
SHARE_KEY_HASH_PATTERN = r"^[0-9a-f]{64}$"

PERMISSION_TYPES = ("read", "download")
ACCESS_MODES = ("one_time", "unlimited")
MAX_SHARE_ITEMS = 50
MAX_EXPIRY_HOURS = 720  # 30 days; presets are 1 h / 24 h / 7 d (§15.8)

# 12-byte GCM IV + wrapped 32-byte DEK + 16-byte tag = 60 bytes at rest.
_MIN_REWRAPPED_BYTES = 12 + 1 + 16
_MAX_REWRAPPED_BYTES = 200


class ShareItemIn(BaseModel):
    model_config = FORBID_EXTRA

    data_id: str = Field(pattern=DATA_ID_PATTERN)
    rewrapped_dek_b64: str = Field(min_length=4, max_length=512)

    @field_validator("rewrapped_dek_b64")
    @classmethod
    def _bounded_base64(cls, value: str) -> str:
        try:
            raw = base64.b64decode(value, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("rewrapped_dek_b64 must be valid base64") from exc
        if not _MIN_REWRAPPED_BYTES <= len(raw) <= _MAX_REWRAPPED_BYTES:
            raise ValueError("rewrapped_dek_b64 has an implausible length")
        return value


class ShareCreateIn(BaseModel):
    model_config = FORBID_EXTRA

    share_id: str = Field(pattern=SHARE_ID_PATTERN)
    data_ids: list[str] = Field(min_length=1, max_length=MAX_SHARE_ITEMS)
    expires_in_hours: int = Field(ge=1, le=MAX_EXPIRY_HOURS)
    permission_type: str = "read"
    recipient_label: str | None = Field(default=None, max_length=100)
    access_mode: str = "unlimited"
    share_key_hash: str = Field(pattern=SHARE_KEY_HASH_PATTERN)
    items: list[ShareItemIn] = Field(min_length=1, max_length=MAX_SHARE_ITEMS)

    @model_validator(mode="after")
    def _consistent(self) -> ShareCreateIn:
        if self.permission_type not in PERMISSION_TYPES:
            raise ValueError(f"permission_type must be one of {PERMISSION_TYPES}")
        if self.access_mode not in ACCESS_MODES:
            raise ValueError(f"access_mode must be one of {ACCESS_MODES}")
        if self.recipient_label is not None:
            stripped = self.recipient_label.strip()
            self.recipient_label = stripped or None
        if len(set(self.data_ids)) != len(self.data_ids):
            raise ValueError("data_ids must be unique")
        item_ids = [it.data_id for it in self.items]
        if len(set(item_ids)) != len(item_ids):
            raise ValueError("items must be unique by data_id")
        if set(item_ids) != set(self.data_ids):
            raise ValueError("items must cover exactly data_ids")
        return self


class ShareUpdateIn(BaseModel):
    model_config = FORBID_EXTRA

    access_mode: str | None = None
    recipient_label: str | None = Field(default=None, max_length=100)
    expires_in_hours: int | None = Field(default=None, ge=1, le=MAX_EXPIRY_HOURS)

    @model_validator(mode="after")
    def _validate(self) -> ShareUpdateIn:
        if self.access_mode is not None and self.access_mode not in ACCESS_MODES:
            raise ValueError(f"access_mode must be one of {ACCESS_MODES}")
        if self.recipient_label is not None:
            stripped = self.recipient_label.strip()
            self.recipient_label = stripped or None
        return self
