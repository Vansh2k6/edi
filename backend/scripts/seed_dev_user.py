"""Seed or update the two demo credentials:
  1. Head PC Admin (``role=admin``) — sees FL Nodes (/fl/head) and FL Logs (/fl/logs).
  2. Standard Vault User (``role=user``) — uses the vault normally without FL admin controls.

Run from ``backend/``:
    ./venv/Scripts/python.exe -m scripts.seed_dev_user
"""
from __future__ import annotations

import argparse
from datetime import UTC, datetime

import pyotp

from app.core.security import hash_password


def ensure_account(
    users,
    *,
    email: str,
    password: str,
    name: str,
    role: str,
) -> dict:
    """Create or update a verified, MFA-ready account in ``users``."""
    norm = email.strip().lower()
    existing = users.get_user_by_email(norm)
    totp_secret = pyotp.random_base32()
    pw_hash = hash_password(password)
    if existing:
        updated = users.update_user(
            existing["user_id"],
            name=name,
            password_hash=pw_hash,
            role=role,
            email_verified=True,
            identity_status="verified",
        )
        return {**(updated or existing), "totp_secret": existing.get("totp_secret") or totp_secret}

    user = users.create_user(
        email=norm,
        name=name,
        password_hash=pw_hash,
        role=role,
        email_verified=True,
        identity_status="verified",
        mfa_status="active",
        totp_secret=totp_secret,
        created_at=datetime.now(UTC).isoformat(),
    )
    return {**user, "totp_secret": totp_secret}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed Head PC admin and standard vault user.")
    parser.add_argument("--admin-email", default="head@vault.local")
    parser.add_argument("--admin-password", default="HeadAdminPass!2026")
    parser.add_argument("--user-email", default="user@vault.local")
    parser.add_argument("--user-password", default="VaultUserPass!2026")
    args = parser.parse_args(argv)

    from app.store.container import users

    admin = ensure_account(
        users,
        email=args.admin_email,
        password=args.admin_password,
        name="Head PC Admin",
        role="admin",
    )
    standard = ensure_account(
        users,
        email=args.user_email,
        password=args.user_password,
        name="Standard Vault User",
        role="user",
    )
    print(f"Head PC Admin : {admin['email']} (role={admin['role']}, totp={admin['totp_secret']})")
    print(
        f"Vault User    : {standard['email']} "
        f"(role={standard['role']}, totp={standard['totp_secret']})"
    )
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
