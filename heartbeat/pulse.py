"""Heartbeat keep-alive pinger.

Run on a schedule (GitHub Action, cron, etc.) to keep the Hugging Face Space
web service awake AND to touch Supabase so its free-tier database does not
hibernate.

Usage:
    SPACE_URL=https://user-space.hf.space \
    SUPABASE_URL=... SUPABASE_SERVICE_KEY=... \
    python heartbeat/pulse.py
"""

from __future__ import annotations

import os
import urllib.request

import supabase


def ping_space() -> None:
    url = (os.environ.get("SPACE_URL") or "").rstrip("/")
    if not url:
        print("SPACE_URL not set; skipping space ping.")
        return
    try:
        with urllib.request.urlopen(f"{url}/health", timeout=15) as resp:
            print(f"Space ping {url}/health -> {resp.status}")
    except Exception as exc:  # pragma: no cover - network
        print(f"Space ping failed: {exc}")


def ping_supabase() -> None:
    supabase_url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_KEY")
    if not supabase_url or not key:
        print("Supabase creds not set; skipping DB ping.")
        return
    try:
        client = supabase.create_client(supabase_url, key)
        client.table("profiles").select("id").limit(1).execute()
        print("Supabase DB ping OK (keeps free tier awake).")
    except Exception as exc:  # pragma: no cover - network
        print(f"Supabase ping failed: {exc}")


if __name__ == "__main__":
    ping_space()
    ping_supabase()
