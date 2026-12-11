"""Server-side role projection: allow-lists per channel (FL_ARCHITECTURE.md 10.1).

Each function builds a NEW dict from an explicit allow-list. It never copies
fields it was not told to copy. Unknown event types project to ``None``.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class Event:
    type: str
    data: dict[str, Any] = field(default_factory=dict)


_ADMIN_FIELDS: dict[str, tuple[str, ...]] = {
    "session_created": ("config", "status"),
    "session_started": ("config", "status"),
    "session_done": ("status", "ledger_head"),
    "session_aborted": ("status", "ledger_head"),
    "node_joined": ("node_id", "profile", "client_kind", "n_train"),
    "node_left": ("node_id", "profile", "client_kind"),
    "weights_out": (
        "round",
        "node_id",
        "w",
        "b",
        "model_sha256",
        "bytes",
        "ledger_i",
        "raw",
    ),
    "weights_in": (
        "round",
        "node_id",
        "w",
        "b",
        "n",
        "metrics",
        "bytes",
        "frame_sha256",
        "delta_norm",
        "checks",
        "ledger_i",
        "raw",
    ),
    # Phase 5 secagg: masked vectors only, never plain per-node weights.
    "masked_in": (
        "round",
        "node_id",
        "masked",
        "n",
        "metrics",
        "bytes",
        "frame_sha256",
        "ledger_i",
    ),
    "round_dropped_secagg": ("round", "reason", "missing"),
    "aggregated": ("round", "w", "b", "contributors", "model_sha256", "fedavg_check"),
    "metrics": ("round", "global", "baselines", "per_node", "ceiling_weights", "note"),
    "node_timeout": ("round", "node_id", "code", "bytes"),
    "round_skipped": ("round", "node_id", "code", "bytes"),
    "violation": ("round", "node_id", "code", "bytes"),
    # FL v1.2: data actions and triggers are head-only. No node/public entry
    # exists for these types, so project_node/project_public return None.
    "data_event": ("node_id", "profile", "kind", "t"),
    "round_trigger": ("round", "trigger", "node_id"),
    "rate_limited": ("node_id", "code"),
}

_NODE_FIELDS: dict[str, tuple[str, ...]] = {
    "welcome": ("node_id", "profile_params", "seed", "config"),
    "round_start": ("round", "w", "b", "model_sha256", "hparams"),
    "receipt": (
        "round",
        "update_sha256",
        "bytes",
        "n_floats",
        "payload_class",
        "checks",
        "accepted",
    ),
    "round_end": ("round", "model_sha256", "global_mae", "global_r2"),
    "session_end": ("status", "artifact_content_sha256"),
    "error": ("code", "message"),
    # Phase 5 secagg key exchange + drop notice (no weight values).
    "secagg_key_list": ("keys", "node_ids"),
    "round_dropped_secagg": ("round", "reason"),
}

_PUBLIC_FIELDS: dict[str, tuple[str, ...]] = {
    "session_started": ("rounds_total", "node_count"),
    "round_done": ("round", "rounds_total", "model_sha256", "node_count", "global"),
    "session_done": ("status",),
}


def _build(event: Event, allowed: tuple[str, ...]) -> dict[str, Any]:
    out: dict[str, Any] = {"type": event.type}
    for key in allowed:
        if key in event.data:
            out[key] = event.data[key]
    return out


def project_admin(event: Event) -> dict[str, Any] | None:
    allowed = _ADMIN_FIELDS.get(event.type)
    if allowed is None:
        return None
    return _build(event, allowed)


def project_node(event: Event, node_id: str) -> dict[str, Any] | None:
    allowed = _NODE_FIELDS.get(event.type)
    if allowed is None:
        return None
    event_node = event.data.get("node_id")
    if event_node is not None and event_node != node_id:
        return None
    return _build(event, allowed)


def project_public(event: Event) -> dict[str, Any] | None:
    allowed = _PUBLIC_FIELDS.get(event.type)
    if allowed is None:
        return None
    return _build(event, allowed)


__all__ = ["Event", "project_admin", "project_node", "project_public"]
