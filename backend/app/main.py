"""FastAPI application (ARCHITECTURE §3)."""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.v1 import api_v1_router
from app.core.envelope import api_error_handler, envelope, error_response
from app.core.errors import ApiError
from app.core.logging import RedactionMiddleware

app = FastAPI(title="Privacy Vault API", version="0.1.0")
app.add_middleware(RedactionMiddleware)
app.include_router(api_v1_router, prefix="/api/v1")


@app.exception_handler(ApiError)
async def handle_api_error(request: Request, exc: ApiError):
    return api_error_handler(request, exc)


@app.exception_handler(RequestValidationError)
async def handle_validation(request: Request, exc: RequestValidationError):
    return error_response("VALIDATION_ERROR", "Request validation failed")


@app.exception_handler(Exception)
async def handle_unexpected(request: Request, exc: Exception):
    # Bug-hunt B2: unhandled exceptions previously fell through to Starlette's
    # plain-text 500, breaking the {status, data, error} contract and leaking
    # framework internals. Every failure now speaks the standard envelope;
    # details stay in the server log only.
    import logging

    logging.getLogger("vault").error("unhandled exception: %s: %s", type(exc).__name__, exc)
    return error_response("INTERNAL_ERROR", "Unexpected server error")


@app.exception_handler(StarletteHTTPException)
async def handle_http_error(request: Request, exc: StarletteHTTPException):
    if exc.status_code == 404:
        return error_response("NOT_FOUND", "Resource not found")
    return error_response("INTERNAL_ERROR", "Unexpected error")


@app.get("/health")
def health():
    return envelope({"app": "privacy-vault", "service": "privacy-vault-api", "state": "ok"})


def create_app() -> FastAPI:
    """Factory entry point (returns the configured singleton app)."""
    return app
