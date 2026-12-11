import pytest
from fastapi.websockets import WebSocketDisconnect

from app.core.security import issue_access_token
from tests.conftest import full_onboard


def _headers(ctx):
    return {"Authorization": f"Bearer {ctx['access_token']}"}


def _head(client):
    token, _ = issue_access_token("head-test", role="admin")
    headers = {"Authorization": f"Bearer {token}"}
    result = client.post(
        "/api/v1/fl/sessions",
        headers=headers,
        json={
            "mode": "live",
            "min_nodes": 1,
            "event_debounce_s": 0,
            "min_round_interval_s": 0,
            "max_rounds": 3,
            "round_timeout_s": 1,
        },
    )
    assert result.status_code == 200
    return headers, result.json()["data"]


def test_autojoin_requires_consent_and_waits_without_a_head(client):
    user = full_onboard(client, "auto-node@example.com")
    assert client.post("/api/v1/fl/vault-join", headers=_headers(user)).status_code == 403
    client.post("/api/v1/fl/vault-consent", headers=_headers(user), json={"profile": "bank"})
    result = client.post("/api/v1/fl/vault-join", headers=_headers(user))
    assert result.status_code == 200
    assert result.json()["data"]["status"] == "waiting"


def test_consent_issues_one_use_ticket_and_join_automatically_starts_round(client):
    user = full_onboard(client, "consent-auto@example.com")
    head_headers, head = _head(client)
    client.post("/api/v1/fl/vault-consent", headers=_headers(user), json={"profile": "bank"})
    joined = client.post("/api/v1/fl/vault-join", headers=_headers(user)).json()["data"]
    assert joined["code"] != head["join_code"]
    assert set(joined) == {"status", "session_id", "profile", "code", "n_train"}
    hello = {
        "type": "hello",
        "code": joined["code"],
        "profile": joined["profile"],
        "client_kind": "vault",
        "n_train": joined["n_train"],
        "proto_version": 1,
    }
    with client.websocket_connect("/api/v1/fl/ws/node") as ws:
        ws.send_json(hello)
        assert ws.receive_json()["type"] == "welcome"
        assert ws.receive_json()["type"] == "round_start"
        assert (
            client.get(f"/api/v1/fl/sessions/{head['session_id']}", headers=head_headers).json()[
                "data"
            ]["status"]
            == "running"
        )
        with client.websocket_connect("/api/v1/fl/ws/node") as replay:
            replay.send_json(hello)
            with pytest.raises(WebSocketDisconnect):
                replay.receive_json()
        assert client.delete("/api/v1/fl/vault-consent", headers=_headers(user)).status_code == 200
    assert client.post("/api/v1/fl/vault-join", headers=_headers(user)).status_code == 403


def test_standard_user_cannot_create_head_session(client):
    user = full_onboard(client, "not-head@example.com")
    assert client.post("/api/v1/fl/sessions", headers=_headers(user), json={}).status_code == 403


def test_transfer_log_contains_exact_hash_bodies_for_browser_verification(client):
    import hashlib
    import json

    headers, head = _head(client)
    from app.api.v1.fl import _registries

    coord = _registries[head["session_id"]][1]
    coord.ledger.append({"dir": "out", "w": [0.0, 1e-7], "b": -0.0})
    response = client.get(f"/api/v1/fl/sessions/{head['session_id']}/transfer-log", headers=headers)
    data = response.json()["data"]
    for entry, body in zip(data["entries"], data["canonical_bodies"], strict=True):
        assert json.loads(body) == {k: v for k, v in entry.items() if k != "hash"}
        assert hashlib.sha256((entry["prev"] + body).encode()).hexdigest() == entry["hash"]
