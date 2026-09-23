"""Structured logging with redaction middleware.

Invariant I8: request/response bodies on /auth/*, /vault/*, /shares/* are
never logged. Body logging is globally OFF; only method, path, status and
duration are emitted — there is no code path that could log a secret.
"""
from __future__ import annotations

import json
import logging
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

logger = logging.getLogger("vault")
logging.basicConfig(level=logging.INFO, format="%(message)s")


class RedactionMiddleware(BaseHTTPMiddleware):
    """Emit only metadata. Bodies are structurally excluded (I8)."""

    async def dispatch(self, request: Request, call_next):
        rid = uuid.uuid4().hex[:12]
        start = time.perf_counter()
        response = await call_next(request)
        duration_ms = round((time.perf_counter() - start) * 1000, 1)
        logger.info(
            json.dumps(
                {
                    "level": "info",
                    "request_id": rid,
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "duration_ms": duration_ms,
                }
            )
        )
        response.headers["X-Request-ID"] = rid
        return response
