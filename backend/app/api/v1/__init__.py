"""API v1 router aggregation."""
from fastapi import APIRouter

from app.api.v1 import auth, risk, shares, vault

api_v1_router = APIRouter()
api_v1_router.include_router(auth.router)
api_v1_router.include_router(vault.router)
api_v1_router.include_router(shares.router)
api_v1_router.include_router(risk.router)
