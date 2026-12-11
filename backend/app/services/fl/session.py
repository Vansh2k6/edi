"""FL session state and config (FL_ARCHITECTURE 8.1-8.3).

Persistence: snapshots, artifacts and ledgers live in KV only (no new
tables). The in-memory ``FLSession`` object is authoritative while the
process lives; KV holds the same JSON so the store seam stays honest.
Data survives only for the life of this backend process until
Postgres/Redis replace the in-memory stores (8.5).
"""

from __future__ import annotations

import asyncio
import json
import secrets
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from app.store import kv_defaults
from app.store.container import kv

JOIN_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
JOIN_TTL_S = 30 * 60
AUDIENCE_TTL_S = 2 * 60 * 60
LEDGER_TTL_S = 30 * 24 * 60 * 60
MAX_SOCKETS_PER_SESSION = 12

# lr default 0.3 is the logged Phase 1 deviation (FL_DECISIONS_LOG #3);
# 0.1 does not meet Gate G1 at 15 rounds.
DEFAULT_CONFIG: dict[str, Any] = {
    "rounds": 15,
    "local_epochs": 2,
    "lr": 0.3,
    "batch": 32,
    "min_nodes": 2,
    "round_timeout_s": 20,
    "seed": 42,
    "quorum": "strict",
    "delta_max_w": 1.2468,
    "delta_max_b": 0.7254,
    "secagg": False,
    "mode": "rounds",
    "min_round_interval_s": 5,
    "event_debounce_s": 3,
    "max_rounds": 200,
}


def _now() -> str:
    return datetime.now(UTC).isoformat()


def sanitize_config(raw: dict | None) -> dict[str, Any]:
    """Merge user config over defaults with bounds (8.2). Raises ValueError."""
    cfg = dict(DEFAULT_CONFIG)
    for key, value in (raw or {}).items():
        if key not in DEFAULT_CONFIG:
            raise ValueError(f"unknown config key: {key}")
        cfg[key] = value
    rounds = int(cfg["rounds"])
    if not 1 <= rounds <= 50:
        raise ValueError("rounds must be 1..50")
    cfg["rounds"] = rounds
    cfg["local_epochs"] = max(1, min(10, int(cfg["local_epochs"])))
    cfg["batch"] = max(1, min(1024, int(cfg["batch"])))
    cfg["min_nodes"] = max(1, min(4, int(cfg["min_nodes"])))
    cfg["round_timeout_s"] = float(cfg["round_timeout_s"])
    if not 0.5 <= cfg["round_timeout_s"] <= 300:
        raise ValueError("round_timeout_s must be 0.5..300")
    cfg["lr"] = float(cfg["lr"])
    if not 0 < cfg["lr"] <= 2:
        raise ValueError("lr must be in (0, 2]")
    cfg["seed"] = int(cfg["seed"])
    if cfg["quorum"] not in ("strict", "lenient"):
        raise ValueError("quorum must be strict or lenient")
    cfg["delta_max_w"] = float(cfg["delta_max_w"])
    cfg["delta_max_b"] = float(cfg["delta_max_b"])
    if cfg["delta_max_w"] <= 0 or cfg["delta_max_b"] <= 0:
        raise ValueError("delta_max values must be positive")
    cfg["secagg"] = bool(cfg["secagg"])
    if cfg["mode"] not in ("rounds", "live"):
        raise ValueError('mode must be "rounds" or "live"')
    cfg["min_round_interval_s"] = float(cfg["min_round_interval_s"])
    if not 0 <= cfg["min_round_interval_s"] <= 300:
        raise ValueError("min_round_interval_s must be 0..300")
    cfg["event_debounce_s"] = float(cfg["event_debounce_s"])
    if not 0 <= cfg["event_debounce_s"] <= 300:
        raise ValueError("event_debounce_s must be 0..300")
    cfg["max_rounds"] = int(cfg["max_rounds"])
    if not 1 <= cfg["max_rounds"] <= 1000:
        raise ValueError("max_rounds must be 1..1000")
    return cfg


def new_join_code() -> str:
    return "".join(secrets.choice(JOIN_ALPHABET) for _ in range(8))


def new_audience_token() -> str:
    return secrets.token_hex(16)  # 128-bit


@dataclass
class NodeConn:
    node_id: str
    profile: str
    client_kind: str
    n_train: int
    transport: Any = None
    connected: bool = True
    violations: int = 0
    rogue: str | None = None
    inbox: asyncio.Queue = field(default_factory=asyncio.Queue)
    receiver: Any = None
    seen_rounds: set[int] = field(default_factory=set)
    user_id: str | None = None
    auth_epoch: int = 0


@dataclass
class FLSession:
    session_id: str
    owner_id: str
    config: dict[str, Any]
    status: str = "created"  # created -> lobby -> running -> done|aborted
    join_code: str = ""
    audience_token: str = ""
    created_at: str = field(default_factory=_now)
    codes_revoked: bool = False

    def public_dict(self) -> dict[str, Any]:
        return {
            "session_id": self.session_id,
            "status": self.status,
            "config": dict(self.config),
            "created_at": self.created_at,
            "owner_id": self.owner_id,
        }

    def save(self) -> None:
        kv.set(kv_defaults.fl_session_key(self.session_id), json.dumps(self.public_dict()))

    def save_secrets(self) -> None:
        if self.join_code and not self.codes_revoked:
            kv.set(
                kv_defaults.fl_join_key(self.join_code),
                self.session_id,
                ttl_s=JOIN_TTL_S,
            )
        if self.audience_token and not self.codes_revoked:
            kv.set(
                kv_defaults.fl_view_key(self.audience_token),
                self.session_id,
                ttl_s=AUDIENCE_TTL_S,
            )

    def revoke_codes(self) -> None:
        self.codes_revoked = True
        if self.join_code:
            kv.pop(kv_defaults.fl_join_key(self.join_code))
        if self.audience_token:
            kv.pop(kv_defaults.fl_view_key(self.audience_token))
        self.save()


def session_id_for_join_code(code: str) -> str | None:
    return kv.get(kv_defaults.fl_join_key(code))


def session_id_for_token(token: str) -> str | None:
    return kv.get(kv_defaults.fl_view_key(token))
