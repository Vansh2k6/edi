"""API v1 router aggregation."""
from fastapi import APIRouter

from app.api.v1 import admin, audit, auth, fl, head_auth, risk, shares, vault

api_v1_router = APIRouter()
api_v1_router.include_router(auth.router)
api_v1_router.include_router(head_auth.router)
api_v1_router.include_router(vault.router)
api_v1_router.include_router(shares.router)
api_v1_router.include_router(risk.router)
api_v1_router.include_router(audit.router)
api_v1_router.include_router(admin.router)
api_v1_router.include_router(fl.router)
