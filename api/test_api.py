"""Smoke tests for the FastAPI app (no external services required)."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from httpx import ConnectError
from supabase_auth import errors as auth_errors

from api.main import app
from api.routers import auth as auth_router

client = TestClient(app)


def _fake_auth(**methods: object) -> MagicMock:
    fake = MagicMock()
    for name, value in methods.items():
        getattr(fake.auth, name).side_effect = value
    return fake


def test_health() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_protected_route_requires_auth() -> None:
    res = client.get("/conversations")
    assert res.status_code == 401


def test_protected_route_rejects_bad_token() -> None:
    fake = MagicMock()
    fake.auth.get_user.side_effect = auth_errors.AuthApiError("bad jwt", 401, None)
    with patch("api.security._anon_client", return_value=fake):
        res = client.get(
            "/conversations", headers={"Authorization": "Bearer not-a-real-token"}
        )
    # Either 401 (rejected) - must not be 200.
    assert res.status_code == 401


def test_spa_mount_does_not_break_api() -> None:
    # API routes still resolve even if the SPA directory is absent.
    fake = _fake_auth(
        sign_in_with_password=auth_errors.AuthApiError("Invalid login", 400, None),
        sign_up=auth_errors.AuthApiError("Invalid login", 400, None),
    )
    with patch.object(auth_router, "_client", return_value=fake):
        res = client.post("/auth/login", json={"email": "x", "password": "y"})
    assert res.status_code == 401
    assert res.headers["content-type"].startswith("application/json")


def test_login_reports_outage_as_503_not_bad_password() -> None:
    fake = _fake_auth(sign_in_with_password=ConnectError("dns"))
    with patch.object(auth_router, "_client", return_value=fake):
        res = client.post("/auth/login", json={"email": "x", "password": "y"})
    assert res.status_code == 503


def test_signup_reports_outage_as_503() -> None:
    fake = _fake_auth(sign_up=ConnectError("dns"))
    with patch.object(auth_router, "_client", return_value=fake):
        res = client.post("/auth/signup", json={"email": "x", "password": "y"})
    assert res.status_code == 503


def test_refresh_rejects_bad_token() -> None:
    fake = _fake_auth(
        refresh_session=auth_errors.AuthApiError("Invalid Refresh Token", 400, None)
    )
    with patch.object(auth_router, "_client", return_value=fake):
        res = client.post("/auth/refresh", json={"refresh_token": "not-a-real-token"})
    # Must not succeed with an invalid/expired refresh token.
    assert res.status_code == 401


def test_refresh_reports_outage_as_503() -> None:
    fake = _fake_auth(refresh_session=ConnectError("dns"))
    with patch.object(auth_router, "_client", return_value=fake):
        res = client.post("/auth/refresh", json={"refresh_token": "some-token"})
    assert res.status_code == 503


def test_verify_key_requires_auth() -> None:
    res = client.post("/profile/verify-key", json={"api_key": "x"})
    assert res.status_code == 401
