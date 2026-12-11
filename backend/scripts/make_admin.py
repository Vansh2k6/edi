"""Promote an existing user to ``role=admin``.

Run from ``backend/``:
    ./venv/Scripts/python.exe -m scripts.make_admin <email>   # Windows
    ./venv/bin/python -m scripts.make_admin <email>           # POSIX

It only updates an existing account through the store layer. It never creates
users and never touches key material.
"""
from __future__ import annotations

import sys
from collections.abc import Sequence


def promote(users, email: str) -> dict:
    """Set role=admin for an existing email. Raise ``LookupError`` if unknown."""
    user = users.get_user_by_email(email.strip().lower())
    if not user:
        raise LookupError(f"no user with email {email!r}")
    updated = users.update_user(user["user_id"], role="admin")
    if updated is None:
        raise LookupError(f"could not update user {user['user_id']}")
    return updated


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1:
        print("usage: python -m scripts.make_admin <email>", file=sys.stderr)
        return 2
    # Imported here so tests can use ``promote`` without building stores.
    from app.store.container import users

    try:
        user = promote(users, args[0])
    except LookupError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    print(f"{user['email']} -> role={user.get('role')} (user_id={user['user_id']})")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
