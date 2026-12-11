"""make_admin: promote an existing user, refuse unknown emails."""
from __future__ import annotations

import pytest

from app.store.memory import MemoryUserStore
from scripts.make_admin import promote


def test_promote_existing_user() -> None:
    users = MemoryUserStore()
    created = users.create_user(email="admin@example.com", name="A", role="user")
    updated = promote(users, "Admin@Example.com")
    assert updated["role"] == "admin"
    assert users.get_user(created["user_id"])["role"] == "admin"
    assert len(users.users) == 1


def test_unknown_email_is_refused() -> None:
    users = MemoryUserStore()
    with pytest.raises(LookupError):
        promote(users, "nobody@example.com")
    assert users.users == {}


def test_promote_never_creates_a_user() -> None:
    users = MemoryUserStore()
    users.create_user(email="one@example.com", name="One", role="user")
    with pytest.raises(LookupError):
        promote(users, "two@example.com")
    assert len(users.users) == 1
