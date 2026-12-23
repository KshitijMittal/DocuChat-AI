"""User profile / BYOK key."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, HTTPException, status

from api.schemas import ProfileUpdate, VerifyKeyRequest
from api.security import require_auth
from db import crud

router = APIRouter(prefix="/profile", tags=["profile"])


@router.get("")
async def get_profile(user: dict = Depends(require_auth)):
    profile = await asyncio.to_thread(crud.get_profile, user["user_id"])
    return {
        "email": user["email"],
        "has_byok": bool((profile or {}).get("custom_gemini_key")),
        "name": (profile or {}).get("name"),
    }


@router.put("")
async def update_profile(
    req: ProfileUpdate, user: dict = Depends(require_auth)
):
    await asyncio.to_thread(
        crud.update_profile, user["user_id"], req.custom_gemini_key, req.name
    )
    return {"ok": True}


@router.post("/verify-key")
async def verify_key(
    req: VerifyKeyRequest, user: dict = Depends(require_auth)
):
    """Validate a Gemini API key by issuing a minimal authenticated call."""
    def _check() -> None:
        from google import genai

        client = genai.Client(api_key=req.api_key)
        # Forces an authenticated round-trip; raises on an invalid key.
        list(client.models.list())

    try:
        await asyncio.to_thread(_check)
        return {"ok": True}
    except Exception as exc:  # pragma: no cover - network/validation
        from logging import getLogger

        getLogger("docuchat.profile").info(
            "API key verification failed [%s]: %s", type(exc).__name__, exc
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Gemini rejected this API key.",
        ) from exc
