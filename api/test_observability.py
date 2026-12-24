"""Observability gating: nothing talks to Sentry unless a DSN is configured."""

from __future__ import annotations

from unittest.mock import patch

from fastapi.testclient import TestClient

from api import main

client = TestClient(main.app)
DSN = "https://key@example.ingest.sentry.io/1"


def test_init_sentry_skips_without_dsn(monkeypatch) -> None:
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    with patch("sentry_sdk.init") as init:
        assert main.init_sentry() is False
    init.assert_not_called()


def test_init_sentry_initialises_with_dsn(monkeypatch) -> None:
    monkeypatch.setenv("SENTRY_DSN", DSN)
    with patch("sentry_sdk.init") as init:
        assert main.init_sentry() is True
    init.assert_called_once()
    assert init.call_args.kwargs["dsn"] == DSN


def test_config_serves_public_client_config(monkeypatch) -> None:
    monkeypatch.setenv("VITE_SENTRY_DSN", "https://web@example.ingest.sentry.io/2")
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co/")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "publishable-key")
    response = client.get("/config")
    assert response.status_code == 200
    assert response.json() == {
        "sentry_dsn": "https://web@example.ingest.sentry.io/2",
        "supabase_url": "https://example.supabase.co",
        "supabase_anon_key": "publishable-key",
    }


def test_config_is_empty_without_public_settings(monkeypatch) -> None:
    monkeypatch.delenv("VITE_SENTRY_DSN", raising=False)
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_ANON_KEY", raising=False)
    assert client.get("/config").json() == {
        "sentry_dsn": "",
        "supabase_url": "",
        "supabase_anon_key": "",
    }
