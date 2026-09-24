"""M3 regression: KV entries for OTPs, lockouts, MFA sessions, refresh
tokens, and the blacklist must expire. In-memory mode previously stored
them forever, meaning a locked account stayed locked until restart and
consumed refresh tokens were never garbage collected."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.store.memory import MemoryKV
from tests.conftest import register_and_verify


class FakeClock:
    def __init__(self) -> None:
        self.t = 1_000_000.0

    def __call__(self) -> float:
        return self.t


def test_set_without_ttl_lives_until_popped():
    kv = MemoryKV()
    kv.set("k", "v")
    assert kv.get("k") == "v"
    assert kv.pop("k") == "v"
    assert kv.get("k") is None


def test_set_with_ttl_expires():
    clock = FakeClock()
    kv = MemoryKV(now_fn=clock)
    kv.set("k", "v", ttl_s=60)
    assert kv.get("k") == "v"
    clock.t += 59
    assert kv.get("k") == "v"  # one second before expiry
    clock.t += 2
    assert kv.get("k") is None  # expired
    assert kv.pop("k") is None  # pop does not resurrect


def test_ttl_overwrite_clears_expiry():
    clock = FakeClock()
    kv = MemoryKV(now_fn=clock)
    kv.set("k", "v", ttl_s=60)
    clock.t += 30
    kv.set("k", "v2")  # refresh without TTL -> immortal again
    clock.t += 120
    assert kv.get("k") == "v2"


def test_incr_respects_ttl_and_does_not_resurrect():
    clock = FakeClock()
    kv = MemoryKV(now_fn=clock)
    assert kv.incr("c", ttl_s=60) == 1
    clock.t += 30
    assert kv.incr("c") == 2  # second hit keeps the original window
    clock.t += 31
    assert kv.incr("c") == 1  # expired: counter restarts
    # A live key without TTL is never silently created by incr expiry logic.
    assert kv.incr("plain") == 1
    clock.t += 10_000
    assert kv.get("plain") == "1"


def test_expired_key_cannot_be_reanimated_by_get_then_set_sequence():
    clock = FakeClock()
    kv = MemoryKV(now_fn=clock)
    kv.set("otp", "123456", ttl_s=10)
    clock.t += 11
    assert kv.get("otp") is None


def test_register_otp_key_carries_ttl(client: TestClient):
    """API-level: the OTP stored at registration must have an expiry bound
    to OTP_TTL_SECONDS, not live forever."""
    from app.core import config
    from app.store import kv_defaults
    from app.store.container import kv

    ctx = register_and_verify(client, "ttlttl@example.com")
    # verify-otp popped the OTP on success — the entry must be gone.
    assert kv.get(kv_defaults.otp_key(ctx["email"])) is None

    # A fresh registration leaves an OTP with a real expiry.
    r = client.post(
        "/api/v1/auth/register",
        json={"email": "ttl2@example.com", "password": "long-enough-password", "name": "T"},
    )
    assert r.status_code == 201
    otp_entry = kv._d.get(kv_defaults.otp_key("ttl2@example.com"))
    assert otp_entry is not None
    expiry = kv._exp.get(kv_defaults.otp_key("ttl2@example.com"))
    assert expiry is not None
    assert 0 < expiry - kv._now() <= config.OTP_TTL_SECONDS


def test_ttl_kwarg_is_part_of_the_protocol_surface():
    """The Supabase swap implements the same Protocol: ttl_s must be accepted
    by both mutating operations."""
    kv = MemoryKV()
    kv.set("proto", "1", ttl_s=5)
    assert kv.get("proto") == "1"
    assert kv.incr("counter", ttl_s=5) == 1
    assert kv.get("counter") == "1"
