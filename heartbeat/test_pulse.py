"""Heartbeat cron monitor is opt-in via SENTRY_DSN."""

from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator
from unittest.mock import patch

from heartbeat import pulse

DSN = "https://hb@example.ingest.sentry.io/3"


def test_main_pings_without_sentry_when_no_dsn(monkeypatch) -> None:
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    with (
        patch.object(pulse, "ping_space") as space,
        patch.object(pulse, "ping_supabase") as db,
        patch("sentry_sdk.init") as init,
    ):
        pulse.main()
    space.assert_called_once()
    db.assert_called_once()
    init.assert_not_called()


def test_main_wraps_run_in_cron_monitor_when_dsn_set(monkeypatch) -> None:
    monkeypatch.setenv("SENTRY_DSN", DSN)
    entered: list[str] = []

    @contextmanager
    def fake_monitor(monitor_slug: str) -> Iterator[None]:
        entered.append(monitor_slug)
        yield

    with (
        patch.object(pulse, "ping_space"),
        patch.object(pulse, "ping_supabase"),
        patch("sentry_sdk.init") as init,
        patch("sentry_sdk.crons.monitor", fake_monitor),
    ):
        pulse.main()

    init.assert_called_once()
    assert entered == ["docuchat-heartbeat"]
