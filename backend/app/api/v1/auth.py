"""Auth endpoints (ARCHITECTURE §6.1) with ADR-005 scope discipline.

Flow: register → verify-otp (issues onboarding JWT) → register-kek →
register-recovery → recovery/confirm → mfa/enroll → mfa/verify → login →
login/mfa (issues full JWT + refresh cookie) → authenticated routes.

Deviations from the locked stack, all in-memory-mode only:
- Verification/reset OTPs are delivered through SMTP (local MailHog by default).
- TOTP secret is stored in the memory KV, not Vault-encrypted (ADR-004
  applies at the production swap).
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import secrets
from datetime import UTC, datetime

import pyotp
from fastapi import APIRouter, Depends, Request, Response

from app.api.deps import (
    extract_claims,
    require_onboarding,
    require_onboarding_or_user,
    require_user,
)
from app.api.schemas import (
    ChangePasswordIn,
    ConfirmRecoveryIn,
    EraseAccountIn,
    ForgotPasswordIn,
    LoginIn,
    LoginMfaIn,
    MfaVerifyEnrollIn,
    RecoverVaultIn,
    RegenerateBackupCodesIn,
    RegisterIn,
    RegisterKekIn,
    RegisterRecoveryIn,
    ResetPasswordIn,
    UpdateProfileIn,
    VerifyOtpIn,
)
from app.core import config
from app.core.envelope import envelope
from app.core.errors import ApiError
from app.core.ratelimit import limiter
from app.core.security import (
    auth_version,
    backup_code_hash,
    constant_time_equals,
    generate_otp,
    hash_password,
    issue_access_token,
    issue_onboarding_token,
    revoke_user_sessions,
    verify_password,
)
from app.services.audit import emit_alert, emit_audit
from app.services.mail import send_otp_email
from app.store import kv_defaults
from app.store.container import audit, blobs, files, keys, kv, shares, users

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "vault_refresh"


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _totp_counter_at(unix_seconds: int) -> int:
    """RFC 6238 time-step (30 s) for a given unix timestamp."""
    return unix_seconds // 30


_TOTP_NOW = lambda: int(datetime.now(UTC).timestamp())  # noqa: E731 - test seam


def rate_limit(request: Request, bucket: str) -> None:
    limit, window = config.RATE_LIMITS[bucket]
    if not limiter.allow(f"{bucket}:{client_ip(request)}", limit, window):
        raise ApiError("RATE_LIMITED", "Too many requests — slow down")


def _backup_code_hashes(codes: list[str]) -> list[str]:
    return [backup_code_hash(c) for c in codes]


def _generate_backup_codes() -> list[str]:
    return [secrets.token_hex(16) for _ in range(10)]


def _mfa_active(user_id: str, user: dict) -> bool:
    """MFA is active only when status flipped AND an active secret exists
    (pending enrollment secrets live under a different key)."""
    return user.get("mfa_status") == "active" and kv.get(f"totp_active:{user_id}") is not None


def onboarding_complete(user_id: str) -> bool:
    """ADR-005: KEK ∧ recovery ∧ confirmed ∧ MFA active."""
    user = users.get_user(user_id)
    return bool(
        user
        and keys.get_kek_blob(user_id)
        and keys.get_recovery_blob(user_id)
        and keys.get_recovery_confirmed_at(user_id)
        and _mfa_active(user_id, user)
    )


# --------------------------------------------------------------------------
# Registration + OTP
# --------------------------------------------------------------------------


@router.post("/register", status_code=201)
def register(body: RegisterIn, request: Request):
    rate_limit(request, "register")
    existing = users.get_user_by_email(body.email)
    if existing and existing.get("email_verified"):
        raise ApiError("ALREADY_EXISTS", "Email already registered")
    if existing:
        # Bug-hunt H-BUG: an abandoned (email-unverified) registration used to
        # dead-end the address — re-register returned 409 while login could
        # never reach an active state. Resume instead: refresh credentials and
        # re-issue a fresh OTP. The 3/min register rate limit bounds OTP spam.
        users.update_user(
            existing["user_id"],
            name=body.name,
            password_hash=hash_password(body.password),
            identity_status="pending",
            mfa_status="none",
        )
        user = existing
        # Clean slate for the resumed attempt: stale failure counters and
        # lockouts from the abandoned flow must not poison it.
        kv.pop(kv_defaults.otp_attempts_key(user["email"]))
        kv.pop(kv_defaults.lockout_key(user["email"]))
    else:
        role = "admin" if body.email.lower() in config.ADMIN_EMAILS else "user"
        user = users.create_user(
            email=body.email.lower(),
            name=body.name,
            mobile=body.mobile,
            password_hash=hash_password(body.password),
            identity_status="pending",
            mfa_status="none",
            role=role,
            created_at=datetime.now(UTC).isoformat(),
        )
    otp = generate_otp()
    kv.set(kv_defaults.otp_key(user["email"]), otp, ttl_s=config.OTP_TTL_SECONDS)
    emit_audit(user["user_id"], "auth.register", user["user_id"], request=request)
    send_otp_email(user["email"], otp, purpose="Email verification")
    return envelope({"user_id": user["user_id"], "message": "Verification email sent"}, 201)


@router.post("/verify-otp")
def verify_otp(body: VerifyOtpIn, request: Request):
    rate_limit(request, "verify_otp")
    email = body.email.lower()
    user = users.get_user_by_email(email)
    if not user:
        raise ApiError("NOT_FOUND", "Account not found")

    lock_key = kv_defaults.lockout_key(email)
    if kv.get(lock_key):
        raise ApiError("FORBIDDEN", "Too many attempts — locked temporarily")

    stored = kv.get(kv_defaults.otp_key(email))
    if not stored or not constant_time_equals(stored, body.otp_code):
        attempts = kv.incr(kv_defaults.otp_attempts_key(email), ttl_s=config.OTP_LOCKOUT_SECONDS)
        if attempts >= config.OTP_MAX_ATTEMPTS:
            kv.set(lock_key, "1", ttl_s=config.OTP_LOCKOUT_SECONDS)
            raise ApiError("FORBIDDEN", "Too many attempts — locked temporarily")
        raise ApiError("TOKEN_INVALID", "Invalid or expired OTP")

    kv.pop(kv_defaults.otp_key(email))
    kv.pop(kv_defaults.otp_attempts_key(email))
    users.update_user(user["user_id"], email_verified=True)
    token = issue_onboarding_token(user["user_id"])
    return envelope(
        {
            "verified": True,
            "access_token": token,
            "token_type": "bearer",
            "scope": "onboarding",
        }
    )


# --------------------------------------------------------------------------
# Key registration (onboarding scope only) — ADR-002 Option A / ADR-003
# --------------------------------------------------------------------------


@router.post("/register-kek")
def register_kek(body: RegisterKekIn, user_id: str = Depends(require_onboarding)):
    # Server stores the opaque client-wrapped blob verbatim. It must never
    # attempt to interpret, decrypt, or re-wrap it (I1/I2).
    keys.set_kek_blob(user_id, body.wrapped_kek_b64, body.kdf_params, body.salt_b64)
    return envelope({"kek_id": f"kek_{user_id}"})


@router.post("/register-recovery")
def register_recovery(body: RegisterRecoveryIn, user_id: str = Depends(require_onboarding)):
    keys.set_recovery_blob(user_id, body.wrapped_kek_b64, body.iv_b64)
    return envelope({"backup_id": f"rec_{user_id}"})


@router.post("/recovery/confirm")
def confirm_recovery(body: ConfirmRecoveryIn, user_id: str = Depends(require_onboarding)):
    if not keys.get_recovery_blob(user_id):
        raise ApiError("FORBIDDEN", "Register a recovery backup first")
    keys.set_recovery_confirmed(user_id, body.confirmed_at)
    return envelope({"confirmed": True})


@router.get("/recovery-backup")
def get_recovery_backup(user_id: str = Depends(require_onboarding_or_user)):
    blob = keys.get_recovery_blob(user_id)
    if not blob:
        raise ApiError("NOT_FOUND", "No recovery backup registered")
    return envelope(blob)


@router.post("/recover-vault")
def recover_vault(
    body: RecoverVaultIn,
    request: Request,
    user_id: str = Depends(require_onboarding_or_user),
):
    """Passphrase reset: client re-wraps the KEK locally; server stores new
    opaque blobs. DEKs are untouched (ADR-003)."""
    if not keys.get_recovery_blob(user_id):
        raise ApiError("FORBIDDEN", "No recovery backup registered")
    keys.set_kek_blob(user_id, body.new_wrapped_kek_b64, body.new_kdf_params, body.new_salt_b64)
    keys.set_recovery_blob(user_id, body.new_recovery_wrapped_b64, body.new_recovery_iv_b64)
    keys.set_recovery_confirmed(user_id, datetime.now(UTC).isoformat())
    emit_audit(user_id, "auth.vault_recover", user_id, request=request)
    return envelope({"recovered": True})


# --------------------------------------------------------------------------
# MFA (onboarding scope for enrollment; ADR-005: no user_id in bodies)
# --------------------------------------------------------------------------


@router.post("/mfa/enroll")
def mfa_enroll(user_id: str = Depends(require_onboarding)):
    secret = pyotp.random_base32()
    kv.set(f"totp_secret:{user_id}", base64.b64encode(secret.encode()).decode())
    users.update_user(user_id, mfa_status="pending")
    uri = pyotp.totp.TOTP(secret).provisioning_uri(name="vault-user", issuer_name="PrivacyVault")
    return envelope({"qr_uri": uri, "secret": secret, "issuer": "PrivacyVault"})


@router.post("/mfa/verify")
def mfa_verify(body: MfaVerifyEnrollIn, user_id: str = Depends(require_onboarding)):
    raw = kv.get(f"totp_secret:{user_id}")
    if not raw:
        raise ApiError("FORBIDDEN", "Enroll first")
    secret = base64.b64decode(raw).decode()
    totp = pyotp.TOTP(secret)
    if not totp.verify(body.totp_code, valid_window=1):
        raise ApiError("TOKEN_INVALID", "Invalid TOTP code")
    users.update_user(user_id, mfa_status="active")
    kv.pop(f"totp_secret:{user_id}")
    # Store active secret (production: Vault-encrypted per ADR-004)
    kv.set(f"totp_active:{user_id}", base64.b64encode(secret.encode()).decode())
    codes = _generate_backup_codes()
    users.update_user(user_id, backup_code_hashes=_backup_code_hashes(codes))
    # Onboarding completion: issue the full-scope token NOW. This user has
    # just proved email OTP + TOTP — the same strength as a login — so the
    # client can land directly on the dashboard (still ADR-005-compliant:
    # the onboarding token simply expires unused).
    user = users.get_user(user_id)
    access, _ = issue_access_token(user_id, role=user.get("role", "user") if user else "user")
    return envelope(
        {
            "backup_codes": codes,  # shown exactly once
            "access_token": access,
            "token_type": "bearer",
            "user_id": user_id,
        }
    )


# --------------------------------------------------------------------------
# Two-step login
# --------------------------------------------------------------------------


@router.post("/login")
def login(body: LoginIn, request: Request):
    rate_limit(request, "login")
    email = body.email.lower()
    if kv.get(kv_defaults.lockout_key(email)):
        raise ApiError("FORBIDDEN", "Account temporarily locked — try later")

    user = users.get_user_by_email(email)
    if not user or not verify_password(body.password, user.get("password_hash", "")):
        fails = kv.incr(kv_defaults.login_fail_key(email), ttl_s=config.LOGIN_LOCKOUT_SECONDS)
        if user:
            emit_audit(user["user_id"], "auth.login_failed", user["user_id"], request=request)
        if fails >= config.LOGIN_LOCKOUT_THRESHOLD:
            kv.set(kv_defaults.lockout_key(email), "1", ttl_s=config.LOGIN_LOCKOUT_SECONDS)
            if user:
                emit_alert(
                    user["user_id"],
                    "high",
                    "login_lockout",
                    "Account temporarily locked after repeated failed login attempts.",
                )
            raise ApiError("FORBIDDEN", "Account locked after repeated failures")
        raise ApiError("TOKEN_INVALID", "Invalid credentials")

    kv.pop(kv_defaults.login_fail_key(email))
    session_token = secrets.token_urlsafe(32)
    kv.set(
        kv_defaults.mfa_session_key(session_token),
        user["user_id"],
        ttl_s=config.MFA_SESSION_TTL_SECONDS,
    )
    kv.set(
        f"mfa_session_version:{session_token}",
        str(auth_version(user["user_id"])),
        ttl_s=config.MFA_SESSION_TTL_SECONDS,
    )
    return envelope({"mfa_required": True, "session_token": session_token})


@router.post("/login/mfa")
def login_mfa(body: LoginMfaIn, request: Request, response: Response):
    rate_limit(request, "login_mfa")
    uid = kv.get(kv_defaults.mfa_session_key(body.session_token))
    if not uid:
        raise ApiError("TOKEN_INVALID", "MFA session expired — log in again")
    if int(kv.get(f"mfa_session_version:{body.session_token}") or "0") != auth_version(uid):
        raise ApiError("TOKEN_INVALID", "MFA session expired — log in again")
    user = users.get_user(uid)
    if not user or not _mfa_active(uid, user):
        raise ApiError("MFA_REQUIRED", "MFA enrollment incomplete")

    ok = False
    attempts = kv.incr(kv_defaults.totp_attempts_key(uid), ttl_s=config.OTP_LOCKOUT_SECONDS)
    if attempts > config.OTP_MAX_ATTEMPTS:
        raise ApiError("FORBIDDEN", "Too many MFA attempts")
    if body.totp_code:
        secret = base64.b64decode(kv.get(f"totp_active:{uid}") or "").decode()
        totp = pyotp.TOTP(secret)
        # Bug-hunt B1: reject codes from time-steps already consumed by a
        # successful login (replay in the same validity window). The last
        # accepted counter is remembered per user; candidates mirror the old
        # valid_window=1 tolerance (prev/current/next step), but any counter
        # <= the last accepted one is refused.
        last_counter = kv.get(kv_defaults.totp_last_counter_key(uid))
        now_counter = _totp_counter_at(_TOTP_NOW())
        accepted_counter: int | None = None
        for step in (-1, 0, 1):
            candidate = now_counter + step
            if last_counter is not None and candidate <= int(last_counter):
                continue
            if totp.verify(body.totp_code, valid_window=0, for_time=candidate * 30):
                accepted_counter = candidate
                break
        if accepted_counter is not None:
            ok = True
            kv.set(
                kv_defaults.totp_last_counter_key(uid),
                str(accepted_counter),
                ttl_s=config.OTP_LOCKOUT_SECONDS,
            )
    elif body.backup_code:
        ok = users.consume_backup_code(uid, backup_code_hash(body.backup_code))
    if not ok:
        # Bug-hunt B3: session survives failed attempts (retry within TTL);
        # brute force is bounded by the attempts counter + rate limiter.
        raise ApiError("TOKEN_INVALID", "Invalid MFA code")

    # Success: consume the session exactly once and clear the per-user
    # attempts counter (H4: five normal logins must not trip the guard).
    kv.pop(kv_defaults.mfa_session_key(body.session_token))
    kv.pop(f"mfa_session_version:{body.session_token}")
    kv.pop(kv_defaults.totp_attempts_key(uid))

    access, _ = issue_access_token(uid, role=user.get("role", "user"))
    refresh_raw = secrets.token_urlsafe(48)
    refresh_hash = hashlib.sha256(refresh_raw.encode()).hexdigest()
    kv.set(
        kv_defaults.refresh_key(refresh_hash),
        json.dumps({"uid": uid, "ver": auth_version(uid)}),
        ttl_s=int(config.REFRESH_TTL.total_seconds()),
    )
    response.set_cookie(
        REFRESH_COOKIE,
        refresh_raw,
        httponly=True,
        samesite="strict",
        secure=config.VAULT_COOKIE_SECURE,
        max_age=int(config.REFRESH_TTL.total_seconds()),
        path="/api/v1/auth",
    )
    emit_audit(uid, "auth.login", uid, request=request)
    return envelope(
        {
            "access_token": access,
            "token_type": "bearer",
            "expires_in": int(config.ACCESS_TTL.total_seconds()),
            "user_id": uid,
        }
    )


@router.post("/refresh")
def refresh(request: Request, response: Response):
    raw = request.cookies.get(REFRESH_COOKIE)
    if not raw:
        raise ApiError("TOKEN_INVALID", "Missing refresh cookie")
    h = hashlib.sha256(raw.encode()).hexdigest()
    record = kv.pop(kv_defaults.refresh_key(h))
    if not record:
        raise ApiError("TOKEN_INVALID", "Refresh token invalid or rotated")
    entry = json.loads(record) if record.startswith("{") else {"uid": record, "ver": 0}
    uid = entry["uid"]
    if entry["ver"] != auth_version(uid):
        raise ApiError("TOKEN_INVALID", "Session expired — sign in again")
    # Rotation: old hash consumed above; issue a fresh pair.
    user = users.get_user(uid)
    if not user:
        raise ApiError("TOKEN_INVALID", "Session expired — sign in again")
    access, _ = issue_access_token(uid, role=user.get("role", "user") if user else "user")
    new_raw = secrets.token_urlsafe(48)
    new_hash = hashlib.sha256(new_raw.encode()).hexdigest()
    kv.set(
        kv_defaults.refresh_key(new_hash),
        json.dumps({"uid": uid, "ver": auth_version(uid)}),
        ttl_s=int(config.REFRESH_TTL.total_seconds()),
    )
    response.set_cookie(
        REFRESH_COOKIE,
        new_raw,
        httponly=True,
        samesite="strict",
        secure=config.VAULT_COOKIE_SECURE,
        max_age=int(config.REFRESH_TTL.total_seconds()),
        path="/api/v1/auth",
    )
    return envelope({"access_token": access, "expires_in": int(config.ACCESS_TTL.total_seconds())})


@router.post("/logout")
def logout(request: Request, response: Response, claims: dict = Depends(extract_claims)):
    # Blacklist only needs to outlive the access token it names.
    # Blacklist only needs to outlive the access token it names.
    kv.set(
        kv_defaults.blacklist_key(claims["jti"]),
        "1",
        ttl_s=int(config.ACCESS_TTL.total_seconds()),
    )
    raw = request.cookies.get(REFRESH_COOKIE)
    if raw:
        h = hashlib.sha256(raw.encode()).hexdigest()
        kv.pop(kv_defaults.refresh_key(h))
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")
    emit_audit(claims.get("sub"), "auth.logout", claims.get("sub", "unknown"), request=request)
    return envelope({"logged_out": True})


# --------------------------------------------------------------------------
# Profile
# --------------------------------------------------------------------------


@router.get("/me")
def me(user_id: str = Depends(require_user)):
    user = users.get_user(user_id)
    if not user:
        raise ApiError("NOT_FOUND", "User not found")
    return envelope(
        {
            "user_id": user["user_id"],
            "email": user["email"],
            "name": user.get("name"),
            "mobile": user.get("mobile"),
            "role": user.get("role", "user"),
            "mfa_status": user.get("mfa_status"),
            "onboarding_complete": onboarding_complete(user_id),
        }
    )


@router.patch("/me")
def update_me(
    body: UpdateProfileIn,
    request: Request,
    user_id: str = Depends(require_user),
):
    user = users.get_user(user_id)
    if not user:
        raise ApiError("NOT_FOUND", "User not found")
    updates: dict = {}
    if body.name is not None:
        updates["name"] = body.name
    if body.mobile is not None:
        updates["mobile"] = body.mobile
    updated = users.update_user(user_id, **updates) if updates else user
    if updates:
        emit_audit(user_id, "auth.profile_update", user_id, request=request)
    return envelope(
        {
            "user_id": user_id,
            "email": updated["email"] if updated else user["email"],
            "name": updated.get("name") if updated else user.get("name"),
            "mobile": updated.get("mobile") if updated else user.get("mobile"),
            "role": user.get("role", "user"),
            "mfa_status": user.get("mfa_status"),
            "onboarding_complete": onboarding_complete(user_id),
        }
    )


@router.post("/password/change")
def change_password(
    body: ChangePasswordIn,
    request: Request,
    response: Response,
    user_id: str = Depends(require_user),
):
    rate_limit(request, "login")
    user = users.get_user(user_id)
    if not user or not verify_password(body.old_password, user.get("password_hash", "")):
        raise ApiError("TOKEN_INVALID", "Old password incorrect")
    users.update_user(user_id, password_hash=hash_password(body.new_password))
    revoke_user_sessions(user_id)
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")
    emit_audit(user_id, "auth.password_change", user_id, request=request)
    return envelope({"changed": True})


@router.post("/password/forgot")
def forgot_password(body: ForgotPasswordIn, request: Request):
    """Issue a login-password reset OTP (never touches vault passphrase/keys)."""
    rate_limit(request, "verify_otp")
    email = body.email.lower()
    user = users.get_user_by_email(email)
    if user and user.get("email_verified"):
        otp = generate_otp()
        kv.set(f"pwd_otp:{email}", otp, ttl_s=config.OTP_TTL_SECONDS)
        try:
            send_otp_email(email, otp, purpose="Password reset")
        except ApiError:
            kv.pop(f"pwd_otp:{email}")
            # Preserve the same response for existing and absent accounts.
            logging.getLogger("vault").warning("Password reset email delivery unavailable")
        emit_audit(user["user_id"], "auth.password_forgot", user["user_id"], request=request)
    return envelope({"message": "If the account exists, a reset code was emailed"})


@router.post("/password/reset")
def reset_password(body: ResetPasswordIn, request: Request, response: Response):
    """Verify OTP and reset login password only (vault keys remain untouched)."""
    rate_limit(request, "verify_otp")
    email = body.email.lower()
    if kv.get(f"pwd_reset_lock:{email}"):
        raise ApiError("FORBIDDEN", "Too many recovery attempts — try again later")
    user = users.get_user_by_email(email)
    stored = kv.get(f"pwd_otp:{email}")
    needs_backup = bool(user and user.get("mfa_status") == "active")
    supplied_hash = backup_code_hash(body.backup_code or "")
    valid_backup = not needs_backup or any(
        constant_time_equals(supplied_hash, h) for h in (user.get("backup_code_hashes") or [])
    )
    if (
        not user
        or not stored
        or not constant_time_equals(stored, body.otp_code)
        or not valid_backup
    ):
        attempts = kv.incr(f"pwd_reset_attempts:{email}", ttl_s=config.OTP_LOCKOUT_SECONDS)
        if attempts >= config.OTP_MAX_ATTEMPTS:
            kv.set(f"pwd_reset_lock:{email}", "1", ttl_s=config.OTP_LOCKOUT_SECONDS)
        raise ApiError("TOKEN_INVALID", "Invalid or expired reset code or backup code")
    if kv.pop(f"pwd_otp:{email}") != stored:
        raise ApiError("TOKEN_INVALID", "Reset code already used — request a new one")
    if needs_backup and not users.consume_backup_code(user["user_id"], supplied_hash):
        raise ApiError("TOKEN_INVALID", "Backup code already used")
    kv.pop(kv_defaults.login_fail_key(email))
    kv.pop(kv_defaults.lockout_key(email))
    users.update_user(user["user_id"], password_hash=hash_password(body.new_password))
    revoke_user_sessions(user["user_id"])
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")
    kv.pop(f"pwd_reset_attempts:{email}")
    emit_audit(user["user_id"], "auth.password_reset", user["user_id"], request=request)
    return envelope({"reset": True})


@router.post("/passphrase/change")
def change_passphrase(
    body: RecoverVaultIn,
    request: Request,
    user_id: str = Depends(require_user),
):
    """Re-wrap KEK under a new passphrase & Recovery Key (client-side only)."""
    keys.set_kek_blob(user_id, body.new_wrapped_kek_b64, body.new_kdf_params, body.new_salt_b64)
    keys.set_recovery_blob(user_id, body.new_recovery_wrapped_b64, body.new_recovery_iv_b64)
    keys.set_recovery_confirmed(user_id, datetime.now(UTC).isoformat())
    emit_audit(user_id, "auth.passphrase_change", user_id, request=request)
    return envelope({"changed": True})


@router.post("/mfa/backup-codes/regenerate")
def regenerate_backup_codes(
    body: RegenerateBackupCodesIn,
    request: Request,
    user_id: str = Depends(require_user),
):
    user = users.get_user(user_id)
    if not user or not verify_password(body.password, user.get("password_hash", "")):
        raise ApiError("TOKEN_INVALID", "Password incorrect")
    codes = _generate_backup_codes()
    users.update_user(user_id, backup_code_hashes=_backup_code_hashes(codes))
    emit_audit(user_id, "auth.backup_codes_regenerated", user_id, request=request)
    return envelope({"backup_codes": codes})


@router.post("/account/erase")
def erase_account(
    body: EraseAccountIn,
    request: Request,
    response: Response,
    claims: dict = Depends(extract_claims),
):
    """Best-effort crypto-shredding erasure (ADR-012, Phase 8 T8.5)."""
    user_id = claims["sub"]
    if claims.get("scope") != "full" or not claims.get("mfa_verified"):
        raise ApiError("TOKEN_INVALID", "Full authenticated session required")
    user = users.get_user(user_id)
    if not user or not verify_password(body.password, user.get("password_hash", "")):
        raise ApiError("TOKEN_INVALID", "Password incorrect")

    # Emit final audit stub BEFORE deleting the subject_ref mapping so the
    # hash chain remains contiguous & verifiable while disconnecting PII.
    emit_audit(user_id, "account.erase", user_id, request=request)

    for rec in files.list_owned(user_id):
        blobs.delete(rec["object_key"])
        files.delete(rec["data_id"])
    shares.delete_owned(user_id)
    keys.delete_user_keys(user_id)
    audit.delete_subject_ref(user_id)
    kv.pop(f"totp_active:{user_id}")
    kv.pop(f"totp_secret:{user_id}")
    kv.set(
        kv_defaults.blacklist_key(claims["jti"]),
        "1",
        ttl_s=int(config.ACCESS_TTL.total_seconds()),
    )
    raw = request.cookies.get(REFRESH_COOKIE)
    if raw:
        kv.pop(kv_defaults.refresh_key(hashlib.sha256(raw.encode()).hexdigest()))
    response.delete_cookie(REFRESH_COOKIE, path="/api/v1/auth")
    users.delete_user(user_id)
    return envelope({"erased": True})
