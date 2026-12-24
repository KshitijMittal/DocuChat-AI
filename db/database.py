"""
Supabase client initialization.

Two client flavors are provided:

* ``get_admin_supabase`` — built from the **service_role** key. It bypasses
  Row-Level Security and is used *only* for operational tasks (profile upsert
  during login, the heartbeat keep-alive ping). Never expose it to request
  paths that should be tenant-scoped.
* ``get_user_supabase`` — returns the **authenticated user client** for the
  current request. The client is installed per-request via
  ``set_user_supabase`` (driven by the user's Supabase JWT from the
  ``Authorization`` header). All tenant data access (documents, chunks,
  conversations, messages, profiles) goes through this client so that
  Supabase RLS enforces per-user isolation.

Usage::

    from db.database import set_user_supabase, get_user_supabase
    set_user_supabase(client)                 # called once per request
    supabase = get_user_supabase()            # raises if not authenticated
"""

from __future__ import annotations

import os
from contextvars import ContextVar
from typing import Optional

from supabase import Client, create_client


def _url() -> str:
    url = os.environ.get("SUPABASE_URL")
    if not url:
        raise ValueError(
            "SUPABASE_URL must be set. Check your .env file or "
            "hosting environment variables."
        )
    return url


def _service_key() -> str:
    key = os.environ.get("SUPABASE_SERVICE_KEY")
    if not key:
        raise ValueError(
            "SUPABASE_SERVICE_KEY must be set. Check your .env file or "
            "hosting environment variables."
        )
    return key


def _anon_key() -> str:
    key = os.environ.get("SUPABASE_ANON_KEY")
    if not key:
        # Never fall back to the service_role key: an anon client carrying a
        # service key would silently bypass RLS for every user query.
        raise ValueError(
            "SUPABASE_ANON_KEY must be set. Check your .env file or "
            "hosting environment variables."
        )
    return key


def get_admin_supabase() -> Client:
    """Return a service-role client (bypasses RLS). Use sparingly."""
    return create_client(_url(), _service_key())


# ──────────────────────────────────────────────
# Per-request authenticated user client
# ──────────────────────────────────────────────

_user_client_var: ContextVar[Optional[Client]] = ContextVar(
    "user_supabase_client", default=None
)


def set_user_supabase(client: Client) -> None:
    """Install the authenticated user's Supabase client for this request."""
    _user_client_var.set(client)


def get_user_supabase() -> Client:
    """
    Return the authenticated user's Supabase client for the current request.

    The client must be installed via ``set_user_supabase`` (typically by the
    ``require_auth`` FastAPI dependency) before any tenant-scoped DB call.
    Raises ``ValueError`` when no authenticated client is present.
    """
    client = _user_client_var.get()
    if client is None:
        raise ValueError(
            "Not authenticated. Please log in before accessing documents."
        )
    return client


def build_user_supabase(access_token: str, refresh_token: str = "") -> Client:
    """Create an anon-key Supabase client authenticated with the user's JWT."""
    client = create_client(_url(), _anon_key())
    client.auth.set_session(access_token, refresh_token)
    return client
