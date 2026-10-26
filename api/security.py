"""Authentication dependencies: verify the Supabase JWT and install the
per-request authenticated Supabase client via a ContextVar."""

from __future__ import annotations

import asyncio
import os

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import create_client

from db import database

_bearer = HTTPBearer(auto_error=False)


def _anon_client():
    return create_client(
        os.environ.get("SUPABASE_URL", ""),
        os.environ.get("SUPABASE_ANON_KEY") or os.environ.get("SUPABASE_SERVICE_KEY", ""),
    )


async def require_auth(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict:
    """Validate the bearer token, build the user's Supabase client, and return
    a small identity dict ``{user_id, email, token}``. Installs the client on
    the request-scoped ContextVar so ``crud`` calls are tenant-scoped."""
    if creds is None or not creds.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header.",
        )
    token = creds.credentials
    client = _anon_client()
    try:
        res = await asyncio.to_thread(client.auth.get_user, token)
    except Exception as exc:  # invalid/expired token
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired token: {exc}",
        ) from exc

    user = res.user
    if user is None or not user.id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )

    user_client = _anon_client()
    user_client.auth.set_session(token, "")
    database.set_user_supabase(user_client)

    return {
        "user_id": user.id,
        "email": user.email or "",
        "token": token,
    }
