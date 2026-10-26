"""Usage meters (TPM / RPM / RPD)."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from api.security import require_auth
from api.services.usage import usage_tracker

router = APIRouter(prefix="/usage", tags=["usage"])


@router.get("")
async def get_usage(user: dict = Depends(require_auth)):
    return usage_tracker.snapshot(user["user_id"])
