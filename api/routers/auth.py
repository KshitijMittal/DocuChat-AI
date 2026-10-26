"""Authentication: Supabase email login with first-use auto-signup."""

from __future__ import annotations

import os

from fastapi import APIRouter, HTTPException, status
from supabase import create_client

from api.schemas import AuthResponse, LoginRequest, RefreshRequest
from db import crud

router = APIRouter(prefix="/auth", tags=["auth"])


def _client():
    return create_client(
        os.environ.get("SUPABASE_URL", ""),
        os.environ.get("SUPABASE_ANON_KEY") or os.environ.get("SUPABASE_SERVICE_KEY", ""),
    )


@router.post("/login", response_model=AuthResponse)
def login(req: LoginRequest) -> AuthResponse:
    client = _client()
    last_error = "Unknown authentication error."

    def try_sign_in():
        nonlocal last_error
        try:
            res = client.auth.sign_in_with_password(
                {"email": req.email, "password": req.password}
            )
        except Exception as exc:  # pragma: no cover - network/validation
            last_error = str(exc)
            return None
        return res.session if hasattr(res, "session") else None

    session = try_sign_in()
    if not session:
        # First-use registration: create the account, then sign in again.
        try:
            client.auth.sign_up({"email": req.email, "password": req.password})
        except Exception as exc:
            last_error = str(exc)
            logger_auth(exc)
        session = try_sign_in()

    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Authentication failed: {last_error}",
        )

    try:
        user_resp = client.auth.get_user(session.access_token)
        user = user_resp.user if user_resp else None
    except Exception:
        user = None
    if not user or not user.id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication failed: no user returned.",
        )

    try:
        crud.upsert_profile(user.id, user.email or req.email)
    except Exception as exc:  # pragma: no cover - operational
        from logging import getLogger

        getLogger("docuchat.auth").warning("Profile upsert failed: %s", exc)

    return AuthResponse(
        access_token=session.access_token,
        refresh_token=session.refresh_token,
        user_id=user.id,
        email=user.email or "",
    )


@router.post("/signup", response_model=AuthResponse)
def signup(req: LoginRequest) -> AuthResponse:
    client = _client()
    try:
        res = client.auth.sign_up({"email": req.email, "password": req.password})
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Sign-up failed: {exc}",
        ) from exc
    session = res.session if hasattr(res, "session") else None
    if not session:
        # Email confirmation may be required; report success so the UI can
        # inform the user to check their inbox.
        return AuthResponse(
            access_token="", refresh_token="", user_id="", email=req.email
        )
    user = res.user if hasattr(res, "user") else None
    user_id = user.id if user else ""
    try:
        crud.upsert_profile(user_id, req.email)
    except Exception:
        pass
    return AuthResponse(
        access_token=session.access_token,
        refresh_token=session.refresh_token,
        user_id=user_id,
        email=req.email,
    )


@router.post("/refresh", response_model=AuthResponse)
def refresh(req: RefreshRequest) -> AuthResponse:
    """Exchange a valid refresh token for a fresh access/refresh pair.

    Refresh tokens are long-lived (and rotated on each use), so this is what
    keeps a user signed in across long idle periods without re-entering
    credentials.
    """
    client = _client()
    try:
        res = client.auth.refresh_session(req.refresh_token)
    except Exception as exc:  # pragma: no cover - network/validation
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Session expired: {exc}",
        ) from exc

    session = res.session if hasattr(res, "session") else None
    if not session or not session.access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired.",
        )

    user = res.user if hasattr(res, "user") else None
    user_id = user.id if user and getattr(user, "id", None) else ""
    email = (
        (user.email if user and getattr(user, "email", None) else "")
        or getattr(session, "user", None)
        and getattr(session.user, "email", None)
        or ""
    )

    return AuthResponse(
        access_token=session.access_token,
        refresh_token=session.refresh_token,
        user_id=user_id,
        email=email,
    )


def logger_auth(exc: Exception) -> None:
    from logging import getLogger

    getLogger("docuchat.auth").warning("Sign-up failed: %s", exc)
