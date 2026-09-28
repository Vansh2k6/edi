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
