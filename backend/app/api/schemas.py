"""Request schemas — Pydantic v2, extra='forbid' per AGENT.md §7.

user_id is NEVER a field on any schema: ownership always comes from the
token subject (invariant I7).
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

FORBID_EXTRA = ConfigDict(extra="forbid")


class RegisterIn(BaseModel):
    model_config = FORBID_EXTRA

    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=12, max_length=128)
    name: str = Field(min_length=1, max_length=100)
    mobile: str | None = Field(default=None, max_length=20)


class VerifyOtpIn(BaseModel):
    model_config = FORBID_EXTRA

    email: str = Field(min_length=5, max_length=254)
    otp_code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class LoginIn(BaseModel):
    model_config = FORBID_EXTRA

    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class LoginMfaIn(BaseModel):
    model_config = FORBID_EXTRA

    session_token: str = Field(min_length=16, max_length=128)
    totp_code: str | None = Field(default=None, pattern=r"^\d{6}$")
    backup_code: str | None = Field(default=None, min_length=6, max_length=64)


class RegisterKekIn(BaseModel):
    model_config = FORBID_EXTRA

    wrapped_kek_b64: str = Field(min_length=16, max_length=8192)
    kdf_params: dict = Field(default_factory=dict)
    # Client-generated Argon2id salt — not secret (ADR-003), needed verbatim
    # at unlock. Opaque to the server.
    salt_b64: str = Field(min_length=8, max_length=64)


class RegisterRecoveryIn(BaseModel):
    model_config = FORBID_EXTRA

    wrapped_kek_b64: str = Field(min_length=16, max_length=8192)
    iv_b64: str = Field(min_length=8, max_length=64)


class RecoverVaultIn(BaseModel):
    model_config = FORBID_EXTRA

    new_wrapped_kek_b64: str = Field(min_length=16, max_length=8192)
    new_kdf_params: dict = Field(default_factory=dict)
    new_salt_b64: str = Field(min_length=8, max_length=64)
    new_recovery_wrapped_b64: str = Field(min_length=16, max_length=8192)
    new_recovery_iv_b64: str = Field(min_length=8, max_length=64)


class ConfirmRecoveryIn(BaseModel):
    model_config = FORBID_EXTRA

    confirmed_at: str = Field(min_length=8, max_length=64)


class MfaVerifyEnrollIn(BaseModel):
    """Enrollment verification: TOTP code is required (unlike login, where a
    backup code may substitute)."""

    model_config = FORBID_EXTRA

    totp_code: str = Field(pattern=r"^\d{6}$")


class ChangePasswordIn(BaseModel):
    model_config = FORBID_EXTRA

    old_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class ForgotPasswordIn(BaseModel):
    model_config = FORBID_EXTRA

    email: str = Field(min_length=5, max_length=254)


class ResetPasswordIn(BaseModel):
    model_config = FORBID_EXTRA

    email: str = Field(min_length=5, max_length=254)
    otp_code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    new_password: str = Field(min_length=12, max_length=128)
    backup_code: str | None = Field(default=None, min_length=6, max_length=64)


class UpdateProfileIn(BaseModel):
    model_config = FORBID_EXTRA

    name: str | None = Field(default=None, min_length=1, max_length=100)
    mobile: str | None = Field(default=None, max_length=20)


class RegenerateBackupCodesIn(BaseModel):
    model_config = FORBID_EXTRA

    password: str = Field(min_length=1, max_length=128)


class EraseAccountIn(BaseModel):
    model_config = FORBID_EXTRA

    password: str = Field(min_length=1, max_length=128)
    confirm: Literal["DELETE"]
