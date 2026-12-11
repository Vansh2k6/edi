"""FL API: REST under /api/v1/fl (FL_ARCHITECTURE 14) plus three WS channels.

Auth rules (8.3): admin REST uses the existing full-scope JWT (Bearer).
WS secrets arrive in the FIRST message only - never the URL path or query.
Non-owner access to a session reads as 404 (never a generic 403).
Rate limits: 10/min join attempts per IP, max 12 sockets per session.
"""

from __future__ import annotations

import asyncio
import json
import logging
import secrets
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Request, WebSocket, WebSocketDisconnect
from privacyfl.artifact import canonical_json_bytes
from privacyfl.profiles import PROFILES
from privacyfl.projection import Event
from privacyfl.protocol import FrameError, decode, encode

from app.api.deps import require_fl_head, require_user
from app.core.envelope import envelope
from app.core.errors import ApiError
from app.core.ratelimit import limiter
from app.core.security import auth_version, decode_token
from app.services.audit import emit_audit
from app.services.fl.coordinator import Coordinator
from app.services.fl.events import Hub
from app.services.fl.localnode import LocalNode
from app.services.fl.session import (
    MAX_SOCKETS_PER_SESSION,
    FLSession,
    new_audience_token,
    new_join_code,
    sanitize_config,
    session_id_for_join_code,
    session_id_for_token,
)
from app.services.fl.transport import InProcTransport, WebSocketTransport
from app.services.risk import assess_file_record, collect_share_stats
from app.store import kv_defaults
from app.store.container import files as file_store
from app.store.container import kv

logger = logging.getLogger("vault.fl")

router = APIRouter(prefix="/fl", tags=["fl"])

# session_id -> (session, coordinator, hub). In-memory only (8.5).
_registries: dict[str, Any] = {}
_local_tasks: dict[str, list[asyncio.Task]] = {}

# 10 join attempts/min per IP (14).
JOIN_RATE_LIMIT = (10, 60)

# Vault-node endpoints (FL v1.2 Phase D, FL-D35-D41): consent TTL 2 h,
# 30 rows fetches/min/user, at most 500 rows per response.
VAULT_CONSENT_TTL_S = 7200
VAULT_ROWS_RATE_LIMIT = (30, 60)
VAULT_ROWS_MAX = 500

# Idle close: 60 s with no frame on any FL socket.
IDLE_TIMEOUT_S = 60.0


def _get_or_404(session_id: str, owner_id: str) -> tuple[FLSession, Coordinator, Hub]:
    entry = _registries.get(session_id)
    if entry is None:
        stored = kv.get(kv_defaults.fl_session_key(session_id))
        data = json.loads(stored) if stored else None
        if data and data.get("owner_id") == owner_id:
            # Sockets cannot survive a process restart. Retain the saved result
            # and mark unfinished sessions interrupted rather than fabricating activity.
            status = data["status"] if data["status"] in ("done", "aborted") else "aborted"
            session = FLSession(
                session_id=session_id,
                owner_id=owner_id,
                config=data["config"],
                status=status,
                created_at=data["created_at"],
                codes_revoked=True,
            )
            hub = Hub(session_id)
            coord = Coordinator(session=session, hub=hub)
            raw_ledger = kv.get(kv_defaults.fl_ledger_key(session_id))
            if raw_ledger:
                coord.ledger.entries = json.loads(raw_ledger)["entries"]
            raw_artifact = kv.get(kv_defaults.fl_artifact_key(session_id))
            if raw_artifact:
                coord.artifact = json.loads(raw_artifact)
                coord.current_round = coord.artifact["rounds"]
            session.save()
            entry = (session, coord, hub)
            _registries[session_id] = entry
    if entry is None:
        raise ApiError("NOT_FOUND", "Session not found")
    session, coord, hub = entry
    if session.owner_id != owner_id:
        raise ApiError("NOT_FOUND", "Session not found")
    return session, coord, hub


def _check_ws_secret_not_in_url(ws: WebSocket) -> bool:
    """Reject secrets in path/query (8.3): 4403 close if present."""
    path = ws.url.path or ""
    query = str(ws.url.query or "")
    if "token" in path or "access_token" in path or "token" in query or "access_token" in query:
        return False
    return True


async def _close_reject(ws: WebSocket, code: int = 4403) -> None:
    try:
        await ws.close(code=code)
    except Exception as exc:  # noqa: BLE001 - already closed
        logger.debug("fl ws close after reject failed: %s", type(exc).__name__)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


async def _recv_first(ws: WebSocket, timeout: float = 10.0) -> dict[str, Any] | None:
    try:
        raw = await asyncio.wait_for(ws.receive_text(), timeout=timeout)
    except (TimeoutError, WebSocketDisconnect):
        return None
    except Exception:  # noqa: BLE001
        return None
    try:
        data = json.loads(raw)
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


# ---------------------------------------------------------------- REST


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


@router.post("/vault-consent")
async def vault_consent(request: Request, user_id: str = Depends(require_user)) -> dict[str, Any]:
    """Record vault-node consent (FL-D36): audit + KV flag, TTL 2 h.

    Payload stores profile + timestamp only -- never a join code, weights
    or feature rows. Consent gates GET /vault-rows and expires with the KV
    TTL; the user re-consents on the Learn page.
    """
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    profile = str(body.get("profile", "")) if isinstance(body, dict) else ""
    if profile not in PROFILES:
        raise ApiError("VALIDATION_ERROR", f"Unknown profile: {profile}")
    at = _now_iso()
    kv.set(kv_defaults.fl_vault_consent_key(user_id), profile, ttl_s=VAULT_CONSENT_TTL_S)
    emit_audit(
        user_id,
        "fl.vault_node.consent",
        "fl/vault-node",
        request=request,
        payload={"profile": profile, "at": at},
    )
    return envelope({"consent": True, "profile": profile, "expires_in_s": VAULT_CONSENT_TTL_S})


@router.get("/vault-consent")
async def get_vault_consent(user_id: str = Depends(require_user)) -> dict[str, Any]:
    profile = kv.get(kv_defaults.fl_vault_consent_key(user_id))
    return envelope({"consent": profile is not None, "profile": profile})


@router.delete("/vault-consent")
async def withdraw_vault_consent(
    request: Request, user_id: str = Depends(require_user)
) -> dict[str, Any]:
    kv.pop(kv_defaults.fl_vault_consent_key(user_id))
    for _session, coord, _hub in list(_registries.values()):
        for conn in list(coord.nodes.values()):
            if conn.user_id == user_id:
                await conn.transport.close()
                await coord.remove_node(conn.profile, reason="consent_withdrawn")
    emit_audit(user_id, "fl.vault_node.consent_withdrawn", "fl/vault-node", request=request)
    return envelope({"consent": False})


@router.post("/vault-join")
async def auto_join_vault(user_id: str = Depends(require_user)) -> dict[str, Any]:
    preferred = kv.get(kv_defaults.fl_vault_consent_key(user_id))
    if preferred is None:
        raise ApiError("FORBIDDEN", "FL consent required")
    if not limiter.allow(f"fl_auto_join:{user_id}", 30, 60):
        raise ApiError("RATE_LIMITED", "Please wait before retrying participation")
    for _session, coord, _hub in _registries.values():
        if any(c.user_id == user_id and c.connected for c in coord.nodes.values()):
            return envelope({"status": "active_elsewhere"})
    for session, coord, _hub in reversed(list(_registries.values())):
        if (
            session.config.get("mode") != "live"
            or session.config.get("secagg")
            or session.codes_revoked
            or session.status not in ("created", "lobby", "running")
        ):
            continue
        free = [p for p in PROFILES if p not in coord.nodes or not coord.nodes[p].connected]
        if not free:
            return envelope(
                {"status": "waiting", "reason": "All participant slots are currently occupied"}
            )
        profile = preferred if preferred in free else free[0]
        ticket = secrets.token_urlsafe(24)
        kv.set(
            f"fl_vault_join:{ticket}",
            json.dumps(
                {
                    "session_id": session.session_id,
                    "user_id": user_id,
                    "profile": profile,
                    "ver": auth_version(user_id),
                }
            ),
            ttl_s=120,
        )
        return envelope(
            {
                "status": "ready",
                "session_id": session.session_id,
                "profile": profile,
                "code": ticket,
                "n_train": PROFILES[profile].n_train,
            }
        )
    return envelope({"status": "waiting", "reason": "Waiting for Head to open a live session"})


@router.get("/vault-rows")
async def vault_rows(user_id: str = Depends(require_user)) -> dict[str, Any]:
    """Caller's own live feature rows (FL-D36): owner-scoped, consent-gated.

    Returns exactly {rows: [{data_id, x}], count, generated_at} -- no
    file names, categories, sizes or keys ever leave here. Rows are built
    by the same assess_file_record the risk API uses, so x is the single
    truth for both. Rate-limited 30/min/user; at most 500 rows.
    """
    if kv.get(kv_defaults.fl_vault_consent_key(user_id)) is None:
        raise ApiError("FORBIDDEN", "Vault-node consent required")
    if not limiter.allow(
        f"fl_vault_rows:{user_id}", VAULT_ROWS_RATE_LIMIT[0], VAULT_ROWS_RATE_LIMIT[1]
    ):
        raise ApiError("RATE_LIMITED", "Too many vault-row requests. Try again later.")
    stats = collect_share_stats(user_id)
    rows: list[dict[str, Any]] = []
    for rec in file_store.list_owned(user_id, status="active"):
        assessed = assess_file_record(rec, stats)
        rows.append({"data_id": rec["data_id"], "x": assessed["features"]})
        if len(rows) >= VAULT_ROWS_MAX:
            break
    return envelope({"rows": rows, "count": len(rows), "generated_at": _now_iso()})


def _vault_node_left(
    owner_id: str, payload: dict[str, Any], request: Request | None = None
) -> None:
    """Audit fl.vault_node.left (user id + counts only, FL-D40 plan 4.4)."""
    emit_audit(
        owner_id,
        "fl.vault_node.left",
        "fl/vault-node",
        request=request,
        payload=payload,
    )


@router.get("/profiles")
async def list_profiles() -> dict[str, Any]:
    """Public profile catalogue with train/val sizes (14). No session needed."""
    return envelope(
        {
            "profiles": [
                {
                    "name": name,
                    "n_train": PROFILES[name].n_train,
                    "n_val": PROFILES[name].n_val,
                }
                for name in sorted(PROFILES)
            ]
        }
    )


@router.post("/join/check")
async def check_join(request: Request) -> dict[str, Any]:
    """Check a join code without joining: returns free profiles (14).

    Rate-limited like a join attempt. The response never reveals whether
    the code is wrong beyond this single packed answer shape:
    {"valid": false} or {"valid": true, "free": [...]}.
    """
    ip = _client_ip(request)
    if not limiter.allow(f"fl_join:{ip}", JOIN_RATE_LIMIT[0], JOIN_RATE_LIMIT[1]):
        raise ApiError("RATE_LIMITED", "Too many attempts. Try again later.")
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    code = str(body.get("code", "")) if isinstance(body, dict) else ""
    session_id = session_id_for_join_code(code) if code else None
    if not session_id:
        return envelope({"valid": False})
    entry = _registries.get(session_id)
    taken: set[str] = set()
    if entry is not None:
        _session, coord, _hub = entry
        taken = {p for p, c in coord.nodes.items() if c.connected}
        if _session.codes_revoked:
            return envelope({"valid": False})
    free = [name for name in sorted(PROFILES) if name not in taken]
    return envelope({"valid": True, "session_id": session_id, "free": free})


@router.post("/sessions")
async def create_session(
    request: Request, owner_id: str = Depends(require_fl_head)
) -> dict[str, Any]:
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    if not isinstance(body, dict):
        body = {}
    cfg_raw = body.get("config")
    try:
        config = sanitize_config(cfg_raw if isinstance(cfg_raw, dict) else body)
    except ValueError as exc:
        raise ApiError("VALIDATION_ERROR", str(exc)) from exc
    session_id = secrets.token_urlsafe(16)
    session = FLSession(
        session_id=session_id,
        owner_id=owner_id,
        config=config,
        join_code=new_join_code(),
        audience_token=new_audience_token(),
    )
    session.save()
    session.save_secrets()
    kv.set(f"fl_active_session:{owner_id}", session_id)
    hub = Hub(session_id)
    coord = Coordinator(session=session, hub=hub)
    _registries[session_id] = (session, coord, hub)
    await hub.publish(Event("session_created", {"config": dict(config), "status": "created"}))
    return envelope(
        {
            "session_id": session_id,
            "status": session.status,
            "join_code": session.join_code,
            "audience_token": session.audience_token,
            "config": config,
        }
    )


@router.get("/active-session")
async def active_head_session(owner_id: str = Depends(require_fl_head)) -> dict[str, Any]:
    session_id = kv.get(f"fl_active_session:{owner_id}")
    if not session_id:
        return envelope({"session": None})
    session, coord, _hub = _get_or_404(session_id, owner_id)
    return envelope(
        {
            "session": {
                **session.public_dict(),
                "join_code": session.join_code,
                "audience_token": session.audience_token,
                "current_round": coord.current_round,
                "ledger_head": coord.ledger.head,
            }
        }
    )


@router.get("/sessions/{session_id}")
async def get_session(session_id: str, owner_id: str = Depends(require_fl_head)) -> dict[str, Any]:
    session, coord, hub = _get_or_404(session_id, owner_id)
    data = session.public_dict()
    data["nodes"] = [
        {
            "node_id": c.node_id,
            "profile": c.profile,
            "client_kind": c.client_kind,
            "n_train": c.n_train,
            "connected": c.connected,
        }
        for c in coord.nodes.values()
    ]
    data["current_round"] = coord.current_round
    data["ledger_head"] = coord.ledger.head
    return envelope(data)


@router.post("/sessions/{session_id}/start")
async def start_session(
    session_id: str, owner_id: str = Depends(require_fl_head)
) -> dict[str, Any]:
    _session, coord, _hub = _get_or_404(session_id, owner_id)
    if len([c for c in coord.nodes.values() if c.connected]) < int(_session.config["min_nodes"]):
        raise ApiError("VALIDATION_ERROR", "Not enough connected participants to start")
    await coord.start()
    return envelope({"session_id": session_id, "status": _session.status})


@router.post("/sessions/{session_id}/run-round")
async def run_round(session_id: str, owner_id: str = Depends(require_fl_head)) -> dict[str, Any]:
    session, coord, _hub = _get_or_404(session_id, owner_id)
    if session.config.get("mode") != "live":
        raise ApiError("VALIDATION_ERROR", "run-round is only for live sessions")
    started = await coord.request_round("manual")
    return envelope({"session_id": session_id, "status": session.status, "queued": started})


@router.post("/sessions/{session_id}/stop")
async def stop_session(session_id: str, owner_id: str = Depends(require_fl_head)) -> dict[str, Any]:
    session, coord, _hub = _get_or_404(session_id, owner_id)
    if session.config.get("mode") != "live":
        raise ApiError("VALIDATION_ERROR", "stop is only for live sessions")
    await coord.stop()
    return envelope({"session_id": session_id, "status": session.status})


@router.post("/sessions/{session_id}/join-code")
async def new_join_code_ep(
    session_id: str, owner_id: str = Depends(require_fl_head)
) -> dict[str, Any]:
    session, _coord, _hub = _get_or_404(session_id, owner_id)
    if session.join_code:
        kv.pop(kv_defaults.fl_join_key(session.join_code))
    session.join_code = new_join_code()
    session.codes_revoked = False
    session.save_secrets()
    session.save()
    return envelope(
        {"session_id": session_id, "status": session.status, "join_code": session.join_code}
    )


@router.post("/sessions/{session_id}/abort")
async def abort_session(
    session_id: str, owner_id: str = Depends(require_fl_head)
) -> dict[str, Any]:
    _session, coord, _hub = _get_or_404(session_id, owner_id)
    await coord.abort()
    return envelope({"session_id": session_id, "status": _session.status})


@router.post("/sessions/{session_id}/revoke-codes")
async def revoke_codes(session_id: str, owner_id: str = Depends(require_fl_head)) -> dict[str, Any]:
    session, _coord, hub = _get_or_404(session_id, owner_id)
    session.revoke_codes()
    return envelope({"session_id": session_id, "status": session.status})


@router.post("/sessions/{session_id}/local-nodes")
async def add_local_nodes(
    session_id: str,
    request: Request,
    owner_id: str = Depends(require_fl_head),
) -> dict[str, Any]:
    _session, coord, _hub = _get_or_404(session_id, owner_id)
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    profiles = body.get("profiles") if isinstance(body, dict) else None
    rogue = body.get("rogue") if isinstance(body, dict) else None
    if not isinstance(profiles, list) or not profiles:
        raise ApiError("VALIDATION_ERROR", "profiles must be a non-empty list")
    if rogue not in (None, "rows", "poison"):
        raise ApiError("VALIDATION_ERROR", "rogue must be rows or poison")
    added: list[str] = []
    tasks = _local_tasks.setdefault(session_id, [])
    for profile in profiles:
        if profile not in PROFILES:
            raise ApiError("VALIDATION_ERROR", f"Unknown profile: {profile}")
        client, server = InProcTransport.pair()
        node = LocalNode(server, profile, rogue=rogue)
        await coord.register_node(
            profile=profile,
            client_kind="inproc",
            n_train=PROFILES[profile].n_train,
            transport=client,
        )
        task = asyncio.create_task(node.run())
        tasks.append(task)
        added.append(profile)
    return envelope({"session_id": session_id, "added": added})


@router.get("/sessions/{session_id}/artifact")
async def get_artifact(session_id: str, owner_id: str = Depends(require_fl_head)) -> dict[str, Any]:
    _session, coord, _hub = _get_or_404(session_id, owner_id)
    raw = kv.get(kv_defaults.fl_artifact_key(session_id))
    if raw:
        return envelope(json.loads(raw))
    if coord.artifact:
        return envelope(coord.artifact)
    raise ApiError("NOT_FOUND", "Artifact not ready")


@router.get("/sessions/{session_id}/transfer-log")
async def get_transfer_log(
    session_id: str, owner_id: str = Depends(require_fl_head)
) -> dict[str, Any]:
    _session, coord, _hub = _get_or_404(session_id, owner_id)
    raw = kv.get(kv_defaults.fl_ledger_key(session_id))
    ledger = json.loads(raw) if raw else coord.ledger.to_json()
    # JSON.parse loses Python's float spelling (0.0, 1e-07). Include the exact
    # signed bodies; browsers compare their parsed fields before hashing bytes.
    ledger["canonical_bodies"] = [
        canonical_json_bytes({k: v for k, v in entry.items() if k != "hash"}).decode("utf-8")
        for entry in ledger["entries"]
    ]
    return envelope(ledger)


# ---------------------------------------------------------------- WS admin


@router.websocket("/ws/admin")
async def ws_admin(ws: WebSocket) -> None:
    if not _check_ws_secret_not_in_url(ws):
        await _close_reject(ws)
        return
    await ws.accept()
    first = await _recv_first(ws)
    if first is None or first.get("type") != "auth":
        await _close_reject(ws, 4401)
        return
    token = first.get("access_token") or first.get("token") or ""
    session_id = first.get("session_id") or ""
    if not token or not session_id:
        await _close_reject(ws, 4401)
        return
    try:
        claims = decode_token(str(token))
    except ApiError:
        await _close_reject(ws, 4401)
        return
    dedicated_head = claims.get("scope") == "fl_head" and claims.get("role") == "fl_head"
    vault_admin = (
        claims.get("scope") == "full"
        and claims.get("mfa_verified")
        and claims.get("role") == "admin"
    )
    if not (dedicated_head or vault_admin):
        await _close_reject(ws, 4403)
        return
    owner_id = claims["sub"]
    entry = _registries.get(str(session_id))
    if entry is None:
        await _close_reject(ws, 4404)
        return
    session, _coord, hub = entry
    if session.owner_id != owner_id:
        await _close_reject(ws, 4404)
        return
    if hub.socket_count() >= MAX_SOCKETS_PER_SESSION:
        await _close_reject(ws, 4429)
        return
    since = first.get("since")
    since_int = int(since) if isinstance(since, (int, float)) else 0

    async def send_text(text: str) -> None:
        try:
            current = decode_token(str(token))
            if kv.get(kv_defaults.blacklist_key(current["jti"])) is not None:
                raise ApiError("TOKEN_INVALID", "Session expired")
        except ApiError:
            await _close_reject(ws, 4401)
            raise
        await ws.send_text(text)

    hub.add_admin(send_text)
    try:
        for frame_text in hub.replay_since(since_int):
            await send_text(frame_text)
        while True:
            try:
                raw = await asyncio.wait_for(ws.receive_text(), timeout=IDLE_TIMEOUT_S)
            except TimeoutError:
                break
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(msg, dict):
                continue
            if msg.get("type") == "ping":
                await send_text(json.dumps({"type": "pong"}))
    except Exception as exc:  # noqa: BLE001 - disconnect is normal
        logger.debug("fl admin ws ended: %s", type(exc).__name__)
    finally:
        hub.remove_admin(send_text)


# ---------------------------------------------------------------- WS public


@router.websocket("/ws/public")
async def ws_public(ws: WebSocket) -> None:
    if not _check_ws_secret_not_in_url(ws):
        await _close_reject(ws)
        return
    await ws.accept()
    first = await _recv_first(ws)
    if first is None or first.get("type") != "auth":
        await _close_reject(ws, 4401)
        return
    token = str(first.get("token") or first.get("access_token") or "")
    session_id = session_id_for_token(token) if token else None
    if not session_id:
        await _close_reject(ws, 4401)
        return
    entry = _registries.get(session_id)
    if entry is None:
        await _close_reject(ws, 4404)
        return
    _session, _coord, hub = entry
    if hub.socket_count() >= MAX_SOCKETS_PER_SESSION:
        await _close_reject(ws, 4429)
        return

    async def send_text(text: str) -> None:
        await ws.send_text(text)

    hub.add_public(send_text)
    try:
        while True:
            try:
                raw = await asyncio.wait_for(ws.receive_text(), timeout=IDLE_TIMEOUT_S)
            except TimeoutError:
                break
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if isinstance(msg, dict) and msg.get("type") == "ping":
                await ws.send_text(json.dumps({"type": "pong"}))
    except Exception as exc:  # noqa: BLE001
        logger.debug("fl public ws ended: %s", type(exc).__name__)
    finally:
        hub.remove_public(send_text)


# ---------------------------------------------------------------- WS node


@router.websocket("/ws/node")
async def ws_node(ws: WebSocket) -> None:
    if not _check_ws_secret_not_in_url(ws):
        await _close_reject(ws)
        return
    await ws.accept()
    # First frame is the hello (join code); 10/min per IP.
    try:
        raw = await asyncio.wait_for(ws.receive_text(), timeout=10.0)
    except (TimeoutError, WebSocketDisconnect):
        await _close_reject(ws, 4401)
        return
    except Exception:  # noqa: BLE001
        await _close_reject(ws, 4401)
        return
    ip = ws.client.host if ws.client else "unknown"
    try:
        hello = decode(raw)
    except FrameError:
        await _close_reject(ws, 4401)
        return
    if getattr(hello, "type", "") != "hello":
        await _close_reject(ws, 4401)
        return
    vault_identity = None
    if hello.client_kind == "vault":
        ticket = kv.pop(f"fl_vault_join:{hello.code}")
        if ticket:
            vault_identity = json.loads(ticket)
        if (
            not vault_identity
            or vault_identity["profile"] != hello.profile
            or kv.get(kv_defaults.fl_vault_consent_key(vault_identity["user_id"])) is None
            or vault_identity["ver"] != auth_version(vault_identity["user_id"])
        ):
            await _close_reject(ws, 4401)
            return
        session_id = vault_identity["session_id"]
        rate_key = f"fl_vault_ws:{vault_identity['user_id']}"
        limit = 30
    else:
        session_id = session_id_for_join_code(str(hello.code))
        rate_key = f"fl_join:{ip}"
        limit = JOIN_RATE_LIMIT[0]
    if not limiter.allow(rate_key, limit, 60):
        await _close_reject(ws, 4429)
        return
    if not session_id:
        await _close_reject(ws, 4401)
        return
    entry = _registries.get(session_id)
    if entry is None:
        await _close_reject(ws, 4404)
        return
    session, coord, hub = entry
    if session.codes_revoked:
        await _close_reject(ws, 4401)
        return
    if hub.socket_count() >= MAX_SOCKETS_PER_SESSION:
        await _close_reject(ws, 4429)
        return
    profile = str(hello.profile)
    if profile in coord.nodes and coord.nodes[profile].connected:
        try:
            frame = encode({"type": "error", "code": "PROFILE_TAKEN", "message": "profile taken"})
            await ws.send_text(frame.decode())
        except Exception as exc:  # noqa: BLE001
            logger.debug("fl profile-taken send failed: %s", type(exc).__name__)
        await _close_reject(ws, 4409)
        return
    transport = WebSocketTransport(ws)
    conn = await coord.register_node(
        profile=profile,
        client_kind=str(hello.client_kind),
        n_train=int(hello.n_train),
        transport=transport,
        user_id=vault_identity["user_id"] if vault_identity else None,
        auth_epoch=vault_identity["ver"] if vault_identity else 0,
    )
    if vault_identity and session.config.get("mode") == "live":
        await coord.start()
        await coord.request_round("manual")
    # Registration starts inbound processing; this handler only needs to
    # keep the socket open until the transport reports disconnect. The
    # coordinator's receive loop owns recv_text from here on.
    try:
        if conn.receiver is not None:
            await conn.receiver
    except asyncio.CancelledError:
        # Consent withdrawal intentionally cancels the participant receiver.
        pass
    except Exception as exc:  # noqa: BLE001
        logger.debug("fl node ws ended: %s", type(exc).__name__)
    finally:
        if coord.nodes.get(profile) is conn:
            await coord.remove_node(profile)


__all__ = ["router"]
