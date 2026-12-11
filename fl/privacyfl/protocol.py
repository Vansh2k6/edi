"""Wire protocol: Pydantic message models and a strict frame codec (7)."""

from __future__ import annotations

import json
import math
import warnings
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

# Pydantic warns that the wire field "schema" shadows a v1 method; it is the
# spec name, so suppress the harmless warning.
warnings.filterwarnings("ignore", message='Field name "schema"')

FRAME_LIMIT = 2048
PROFILE_NAMES = ("bank", "hospital", "gov", "mobile")
ProfileName = Literal["bank", "hospital", "gov", "mobile"]


class FrameError(ValueError):
    """A frame was rejected (size, shape or value)."""


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class _Message(_Strict):
    type: str


DATA_EVENT_KINDS = ("upload", "share", "revoke", "reclassify", "delete")
DataEventKind = Literal["upload", "share", "revoke", "reclassify", "delete"]
CLIENT_KINDS = ("cli", "browser", "inproc", "vault", "python")
ERROR_CODES = (
    "SCHEMA_VIOLATION",
    "STALE_ROUND",
    "DUPLICATE_UPDATE",
    "UPDATE_OUT_OF_BOUNDS",
    "PROFILE_TAKEN",
    "RATE_LIMITED",
)


class _Weights(_Message):
    w: list[float]
    b: float

    @field_validator("w")
    @classmethod
    def _check_w(cls, value: list[float]) -> list[float]:
        if len(value) != 5:
            raise ValueError("w must have exactly 5 numbers")
        for x in value:
            if abs(x) > 5.0:
                raise ValueError("w value out of bounds (|x| <= 5)")
        return value

    @field_validator("b")
    @classmethod
    def _check_b(cls, value: float) -> float:
        if abs(value) > 5.0:
            raise ValueError("b out of bounds (|b| <= 5)")
        return value


class DataEvent(_Message):
    """N->C: one vault action happened. Kind only; no field can identify a file."""

    type: Literal["data_event"] = "data_event"
    kind: DataEventKind


class Hello(_Message):
    type: Literal["hello"] = "hello"
    code: str = Field(min_length=1, max_length=64)
    profile: ProfileName
    client_kind: Literal["cli", "browser", "inproc", "vault", "python"]
    n_train: int = Field(ge=1, le=100000, strict=True)
    proto_version: int = Field(ge=1, strict=True)


class Welcome(_Message):
    type: Literal["welcome"] = "welcome"
    node_id: str = Field(min_length=1, max_length=64)
    profile_params: dict[str, Any] = Field(default_factory=dict)
    seed: int
    config: dict[str, Any] = Field(default_factory=dict)


class RoundStart(_Weights):
    type: Literal["round_start"] = "round_start"
    round: int = Field(ge=1, strict=True)
    model_sha256: str = Field(max_length=64)
    hparams: dict[str, Any] = Field(default_factory=dict)


class UpdateMetrics(_Strict):
    train_loss: float = Field(ge=0)
    global_mae_on_local_val: float = Field(ge=0)


class Update(_Weights):
    type: Literal["update"] = "update"
    round: int = Field(ge=1, strict=True)
    n: int = Field(ge=1, le=100000, strict=True)
    metrics: UpdateMetrics


class ReceiptChecks(_Strict):
    schema: bool
    round: bool
    replay: bool
    bounds: bool


class Receipt(_Message):
    type: Literal["receipt"] = "receipt"
    round: int = Field(ge=1, strict=True)
    update_sha256: str = Field(max_length=64)
    bytes: int = Field(ge=0, strict=True)
    n_floats: int = Field(ge=0, le=64, strict=True)
    payload_class: Literal["model_parameters"] = "model_parameters"
    checks: ReceiptChecks
    accepted: bool


class RoundEnd(_Message):
    type: Literal["round_end"] = "round_end"
    round: int = Field(ge=1, strict=True)
    model_sha256: str = Field(max_length=64)
    global_mae: float = Field(ge=0)
    global_r2: float


class SessionEnd(_Message):
    type: Literal["session_end"] = "session_end"
    status: Literal["done", "aborted"]
    artifact_content_sha256: str = Field(max_length=64)


class ErrorMessage(_Message):
    type: Literal["error"] = "error"
    code: str = Field(min_length=1, max_length=64)
    message: str = Field(max_length=120)


class Ping(_Message):
    type: Literal["ping"] = "ping"


class Pong(_Message):
    type: Literal["pong"] = "pong"


# SecAgg frames carry 6 masked integers < 2**48 (14 decimal digits each),
# so a masked update is ~150 bytes: still far under the 2048-byte cap.
_MASKED_MAX = (1 << 48) - 1
# X25519 public keys are 32 bytes, base64url without padding: 43 chars.
_PUBKEY_RE = r"^[A-Za-z0-9_-]{1,64}$"


class SecaggKey(_Message):
    """N->C: advertise this session's X25519 public key (Phase 5)."""

    type: Literal["secagg_key"] = "secagg_key"
    pubkey: str = Field(pattern=_PUBKEY_RE, max_length=64)


class SecaggKeyList(_Message):
    """C->N: every peer's public key in agreed order (Phase 5)."""

    type: Literal["secagg_key_list"] = "secagg_key_list"
    keys: list[str] = Field(min_length=1, max_length=8)
    node_ids: list[str] = Field(min_length=1, max_length=8)

    @field_validator("keys", "node_ids")
    @classmethod
    def _same_len(cls, value: list[str]) -> list[str]:
        for item in value:
            if len(item) > 64:
                raise ValueError("secagg key list item too long")
        return value


class MaskedUpdate(_Message):
    """N->C: masked n*w (fixed point) + n in the clear (architecture 15)."""

    type: Literal["masked_update"] = "masked_update"
    round: int = Field(ge=1, strict=True)
    masked: list[int] = Field(min_length=6, max_length=6)
    n: int = Field(ge=1, le=100000, strict=True)
    metrics: UpdateMetrics

    @field_validator("masked")
    @classmethod
    def _check_masked(cls, value: list[int]) -> list[int]:
        for x in value:
            if x < 0 or x > _MASKED_MAX:
                raise ValueError("masked value out of range (0..2**48)")
        return value


class RoundDroppedSecagg(_Message):
    """C->N: a round was dropped because a masked update was missing."""

    type: Literal["round_dropped_secagg"] = "round_dropped_secagg"
    round: int = Field(ge=1, strict=True)
    reason: str = Field(max_length=120)


_MESSAGE_CLASSES = (
    Hello,
    Welcome,
    RoundStart,
    Update,
    MaskedUpdate,
    SecaggKey,
    SecaggKeyList,
    RoundDroppedSecagg,
    DataEvent,
    Receipt,
    RoundEnd,
    SessionEnd,
    ErrorMessage,
    Ping,
    Pong,
)

MESSAGE_MODELS: dict[str, type[_Message]] = {
    cls.model_fields["type"].default: cls for cls in _MESSAGE_CLASSES
}


def encode(message: BaseModel | dict) -> bytes:
    """Validate and serialize a message; enforce the 2048-byte cap."""
    if isinstance(message, BaseModel):
        obj = message.model_dump()
    elif isinstance(message, dict):
        msg_type = message.get("type")
        model = MESSAGE_MODELS.get(msg_type)
        if model is None:
            raise FrameError(f"unknown type: {msg_type!r}")
        try:
            obj = model.model_validate(message).model_dump()
        except ValidationError as exc:
            raise FrameError(f"invalid {msg_type} frame: {_first_error(exc)}") from exc
    else:
        raise TypeError("encode expects a pydantic model or a dict")

    raw = json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
    if len(raw) > FRAME_LIMIT:
        raise FrameError(f"frame too large: {len(raw)} > {FRAME_LIMIT}")
    return raw


def decode(raw: bytes | str) -> _Message:
    """Enforce the size cap BEFORE parsing, then validate strictly."""
    data = raw.encode("utf-8") if isinstance(raw, str) else raw
    if len(data) > FRAME_LIMIT:
        raise FrameError(f"frame too large: {len(data)} > {FRAME_LIMIT}")
    try:
        obj = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise FrameError(f"not JSON: {exc}") from exc
    if not isinstance(obj, dict):
        raise FrameError("frame is not a JSON object")

    msg_type = obj.get("type")
    model = MESSAGE_MODELS.get(msg_type)
    if model is None:
        raise FrameError(f"unknown type: {msg_type!r}")
    try:
        return model.model_validate(obj)
    except ValidationError as exc:
        raise FrameError(f"invalid {msg_type} frame: {_first_error(exc)}") from exc


def check_update(
    update: Update,
    *,
    current_round: int,
    w_global: list[float] | tuple[float, ...],
    b_global: float,
    delta_max_w: float,
    delta_max_b: float,
    seen: bool,
) -> tuple[bool, dict[str, bool], str | None, float]:
    """Round/replay/bounds checks for an already schema-valid update (7.2).

    ``seen`` is True when this (connection, round) already produced an
    accepted update. Returns (accepted, checks, error_code, delta_norm).
    The first failing check in schema/round/replay/bounds order sets the code.
    """
    checks = {
        "schema": True,
        "round": update.round == current_round,
        "replay": not seen,
    }
    delta_norm = math.sqrt(sum((float(a) - float(g)) ** 2 for a, g in zip(update.w, w_global)))
    checks["bounds"] = delta_norm <= delta_max_w and abs(update.b - b_global) <= delta_max_b
    if not checks["round"]:
        return False, checks, "STALE_ROUND", delta_norm
    if not checks["replay"]:
        return False, checks, "DUPLICATE_UPDATE", delta_norm
    if not checks["bounds"]:
        return False, checks, "UPDATE_OUT_OF_BOUNDS", delta_norm
    return True, checks, None, delta_norm


def _first_error(exc: ValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "validation failed"
    return str(errors[0].get("msg", "validation failed"))


__all__ = [
    "CLIENT_KINDS",
    "DATA_EVENT_KINDS",
    "ERROR_CODES",
    "FRAME_LIMIT",
    "MESSAGE_MODELS",
    "PROFILE_NAMES",
    "DataEvent",
    "DataEventKind",
    "ErrorMessage",
    "FrameError",
    "Hello",
    "MaskedUpdate",
    "Ping",
    "Pong",
    "Receipt",
    "ReceiptChecks",
    "RoundDroppedSecagg",
    "RoundEnd",
    "RoundStart",
    "SecaggKey",
    "SecaggKeyList",
    "SessionEnd",
    "Update",
    "UpdateMetrics",
    "Welcome",
    "check_update",
    "decode",
    "encode",
]
