"""Verification mail: local SMTP/MailHog in normal use; explicit test capture."""

from __future__ import annotations

import smtplib
from email.message import EmailMessage

from app.core import config
from app.core.errors import ApiError

# Used only with VAULT_MAIL_BACKEND=memory, never as an SMTP fallback.
outbox: list[EmailMessage] = []


def send_otp_email(email: str, code: str, *, purpose: str) -> None:
    if any(c in email for c in "\r\n,;"):
        raise ApiError("VALIDATION_ERROR", "Invalid email address")
    message = EmailMessage()
    message["From"] = config.MAIL_FROM
    message["To"] = email
    message["Subject"] = f"Privacy Vault — {purpose}"
    message.set_content(
        f"Your {purpose.lower()} code: {code}\n\n"
        f"This code expires in {config.OTP_TTL_SECONDS // 60} minutes and works once.\n"
        "If you did not request this, ignore this message. Do not share the code.\n"
    )
    if config.MAIL_BACKEND == "memory":
        outbox.append(message)
        return
    if config.MAIL_BACKEND != "smtp":
        raise ApiError("MAIL_DELIVERY_FAILED", "Email delivery is not configured")
    try:
        with smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=5) as smtp:
            if config.SMTP_STARTTLS:
                smtp.starttls()
            if config.SMTP_USERNAME:
                smtp.login(config.SMTP_USERNAME, config.SMTP_PASSWORD)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        # No address, message body or credentials in errors/logs.
        raise ApiError(
            "MAIL_DELIVERY_FAILED", "Email delivery unavailable. Try again shortly."
        ) from exc
