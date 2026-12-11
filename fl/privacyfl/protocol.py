"""Wire protocol: Pydantic message models and a strict frame codec (7)."""

from __future__ import annotations

import json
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


class Hello(_Message):
    type: Literal["hello"] = "hello"
    code: str = Field(min_length=1, max_length=64)
    profile: ProfileName
    client_kind: str = Field(min_length=1, max_length=16)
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


_MESSAGE_CLASSES = (
    Hello,
    Welcome,
    RoundStart,
    Update,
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

    raw = json.dumps(
        obj, sort_keys=True, separators=(",", ":"), allow_nan=False
    ).encode("utf-8")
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


def _first_error(exc: ValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "validation failed"
    return str(errors[0].get("msg", "validation failed"))


__all__ = [
    "FRAME_LIMIT",
    "MESSAGE_MODELS",
    "PROFILE_NAMES",
    "ErrorMessage",
    "FrameError",
    "Hello",
    "Ping",
    "Pong",
    "Receipt",
    "ReceiptChecks",
    "RoundEnd",
    "RoundStart",
    "SessionEnd",
    "Update",
    "UpdateMetrics",
    "Welcome",
    "decode",
    "encode",
]
