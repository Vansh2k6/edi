"""Error codes per ARCHITECTURE §8.1."""

from __future__ import annotations

ERROR_CODES = {
    "VALIDATION_ERROR": 400,
    "TOKEN_EXPIRED": 401,
    "TOKEN_INVALID": 401,
    "MFA_REQUIRED": 401,
    "FORBIDDEN": 403,
    "NOT_FOUND": 404,
    "ALREADY_EXISTS": 409,
    "FILE_TOO_LARGE": 413,
    "CLASSIFICATION_MISMATCH": 422,
    "RATE_LIMITED": 429,
    "INTERNAL_ERROR": 500,
    "MAIL_DELIVERY_FAILED": 503,
}


class ApiError(Exception):
    """Typed API error rendered through the standard envelope."""

    def __init__(self, code: str, message: str, status: int | None = None) -> None:
        if code not in ERROR_CODES:
            raise ValueError(f"unknown error code: {code}")
        self.code = code
        self.message = message
        self.status = status or ERROR_CODES[code]
        super().__init__(message)
