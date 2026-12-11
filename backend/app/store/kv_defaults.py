"""Namespaced KV key builders — one vocabulary for OTPs, sessions, blacklist."""

OTP_KEY = "otp:{email}"
OTP_ATTEMPTS_KEY = "otp_attempts:{email}"
MFA_SESSION_KEY = "mfa_session:{token}"
REFRESH_KEY = "refresh:{jti}"
BLACKLIST_KEY = "bl:{jti}"
TOTP_ATTEMPTS_KEY = "totp_attempts:{user_id}"
TOTP_LAST_COUNTER_KEY = "totp_last_counter:{user_id}"
LOGIN_FAIL_KEY = "login_fail:{email}"
LOCKOUT_KEY = "lockout:{email}"
# FL simulation (Phase 2): join codes, audience tokens, session snapshots,
# artifacts and transfer ledgers. Values are JSON strings (KV is
# string-valued); the join/audience values are the owning session id.
FL_JOIN_KEY = "fl_join:{code}"
FL_VIEW_KEY = "fl_view:{token}"
FL_SESSION_KEY = "fl_session:{id}"
FL_ARTIFACT_KEY = "fl_artifact:{id}"
FL_LEDGER_KEY = "fl_ledger:{id}"
FL_VAULT_CONSENT_KEY = "fl_vault_consent:{user_id}"


def otp_key(email: str) -> str:
    return OTP_KEY.format(email=email.lower())


def otp_attempts_key(email: str) -> str:
    return OTP_ATTEMPTS_KEY.format(email=email.lower())


def mfa_session_key(token: str) -> str:
    return MFA_SESSION_KEY.format(token=token)


def refresh_key(jti: str) -> str:
    return REFRESH_KEY.format(jti=jti)


def blacklist_key(jti: str) -> str:
    return BLACKLIST_KEY.format(jti=jti)


def totp_attempts_key(user_id: str) -> str:
    return TOTP_ATTEMPTS_KEY.format(user_id=user_id)


def totp_last_counter_key(user_id: str) -> str:
    return TOTP_LAST_COUNTER_KEY.format(user_id=user_id)


def login_fail_key(email: str) -> str:
    return LOGIN_FAIL_KEY.format(email=email.lower())


def lockout_key(email: str) -> str:
    return LOCKOUT_KEY.format(email=email.lower())


def fl_join_key(code: str) -> str:
    return FL_JOIN_KEY.format(code=code)


def fl_view_key(token: str) -> str:
    return FL_VIEW_KEY.format(token=token)


def fl_session_key(session_id: str) -> str:
    return FL_SESSION_KEY.format(id=session_id)


def fl_artifact_key(session_id: str) -> str:
    return FL_ARTIFACT_KEY.format(id=session_id)


def fl_ledger_key(session_id: str) -> str:
    return FL_LEDGER_KEY.format(id=session_id)


def fl_vault_consent_key(user_id: str) -> str:
    return FL_VAULT_CONSENT_KEY.format(user_id=user_id)
