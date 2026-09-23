"""Envelope helpers for the standard API response shape (ARCHITECTURE §6)."""
from __future__ import annotations

from typing import Any

from fastapi.responses import JSONResponse

from app.core.errors import ERROR_CODES, ApiError


def envelope(data: Any = None, status: int = 200) -> dict[str, Any]:
    return {"status": "success", "data": data, "error": None}


def error_body(code: str, message: str) -> dict[str, Any]:
    return {
        "status": "error",
        "data": None,
        "error": {"code": code, "message": message},
    }


def error_response(code: str, message: str, status: int | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=status or ERROR_CODES.get(code, 500),
        content=error_body(code, message),
    )


def api_error_handler(_request, exc: ApiError) -> JSONResponse:
    return error_response(exc.code, exc.message, exc.status)
