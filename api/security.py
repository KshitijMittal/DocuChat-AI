"""Authentication dependencies: verify the Supabase JWT and install the
per-request authenticated Supabase client via a ContextVar."""

from __future__ import annotations

import asyncio
import os

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import create_client
from supabase_auth import errors as auth_errors

from db import database

_bearer = HTTPBearer(auto_error=False)


def _anon_client():
    url = os.environ.get("SUPABASE_URL", "")
    anon_key = os.environ.get("SUPABASE_ANON_KEY", "")
    # Never fall back to the service_role key here: that client bypasses RLS.
    if not url or not anon_key:
        raise RuntimeError("Supabase URL / anon key are not configured.")
    return create_client(url, anon_key)


def is_invalid_token_error(exc: Exception) -> bool:
    """True only when Supabase explicitly rejected the user's token.

    Network/outage/5xx/429 failures return False so callers answer 503 and
    clients keep the session instead of bouncing the user to sign-in.
    """
    if isinstance(
        exc,
        (
            auth_errors.AuthInvalidJwtError,
            auth_errors.AuthSessionMissingError,
        ),
    ):
        return True
    if isinstance(exc, auth_errors.AuthRetryableError):
        return False
    if isinstance(exc, auth_errors.AuthApiError):
        code = getattr(exc, "status", None)
        if isinstance(code, int) and code in (400, 401, 403, 404, 422):
            return True
        if isinstance(code, int) and (code >= 500 or code == 429):
            return False
        text = str(exc).lower()
        return any(
            needle in text
            for needle in ("invalid", "expired", "jwt", "unauthorized")
        )
    if isinstance(exc, (httpx.HTTPError, ConnectionError, TimeoutError, OSError)):
        return False
    return False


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
    try:
        client = _anon_client()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is not configured.",
        ) from exc
    try:
        res = await asyncio.to_thread(client.auth.get_user, token)
    except Exception as exc:
        if is_invalid_token_error(exc):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired token.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable. Try again.",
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
