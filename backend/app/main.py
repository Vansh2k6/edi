"""FastAPI application (ARCHITECTURE §3)."""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.v1 import api_v1_router
from app.core import config
from app.core.envelope import api_error_handler, envelope, error_response
from app.core.errors import ApiError
from app.core.logging import RedactionMiddleware


def _default_dist() -> Path:
    """Repo ``frontend/dist`` (``backend/app/main.py`` -> repo root)."""
    return Path(__file__).resolve().parents[2] / "frontend" / "dist"


def mount_spa(app: FastAPI, dist_dir: Path | None = None) -> bool:
    """Serve the built SPA from the API port when ``VAULT_SERVE_SPA`` is on.

    ``/api`` and ``/health`` always keep their own routes. Any other GET path
    falls back to ``index.html`` so client-side routes survive a reload.
    Returns True when the SPA was mounted. Never mounts when the flag is off
    or ``dist/index.html`` is missing, so API behaviour is unchanged.
    """
    dist = (dist_dir if dist_dir is not None else _default_dist()).resolve()
    if not (config.VAULT_SERVE_SPA and dist.is_dir() and (dist / "index.html").is_file()):
        return False

    assets = dist / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str):
        if (
            full_path == "api"
            or full_path.startswith("api/")
            or full_path == "health"
            or full_path.startswith("health/")
        ):
            raise StarletteHTTPException(status_code=404)
        target = (dist / full_path).resolve()
        if not target.is_relative_to(dist):
            raise StarletteHTTPException(status_code=404)
        if full_path and target.is_file():
            return FileResponse(target)
        return FileResponse(dist / "index.html")

    return True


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


# Registered last so /api and /health win. No-op unless VAULT_SERVE_SPA is on.
mount_spa(app)


def create_app() -> FastAPI:
    """Factory entry point (returns the configured singleton app)."""
    return app
