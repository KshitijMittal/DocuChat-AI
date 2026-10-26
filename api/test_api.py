"""Smoke tests for the FastAPI app (no external services required)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from api.main import app


def test_health() -> None:
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_protected_route_requires_auth() -> None:
    client = TestClient(app)
    res = client.get("/conversations")
    assert res.status_code == 401


def test_protected_route_rejects_bad_token() -> None:
    client = TestClient(app)
    res = client.get(
        "/conversations", headers={"Authorization": "Bearer not-a-real-token"}
    )
    # Either 401 (rejected) — must not be 200.
    assert res.status_code == 401


def test_spa_mount_does_not_break_api() -> None:
    client = TestClient(app)
    # API routes still resolve even if the SPA directory is absent.
    res = client.post("/auth/login", json={"email": "x", "password": "y"})
    assert res.status_code in (400, 401)


def test_refresh_rejects_bad_token() -> None:
    client = TestClient(app)
    res = client.post("/auth/refresh", json={"refresh_token": "not-a-real-token"})
    # Must not succeed with an invalid/expired refresh token.
    assert res.status_code == 401


def test_verify_key_requires_auth() -> None:
    client = TestClient(app)
    res = client.post("/profile/verify-key", json={"api_key": "x"})
    assert res.status_code == 401
