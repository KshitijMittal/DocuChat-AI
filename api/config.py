"""Application configuration, sourced from environment variables."""

from __future__ import annotations

import os


def _csv_list(value: str | None) -> list[str]:
    if not value:
        return []
    return [item.strip() for item in value.split(",") if item.strip()]


class Settings:
    # Supabase
    SUPABASE_URL: str = os.environ.get("SUPABASE_URL", "")
    SUPABASE_ANON_KEY: str = os.environ.get("SUPABASE_ANON_KEY", "")
    SUPABASE_SERVICE_KEY: str = os.environ.get("SUPABASE_SERVICE_KEY", "")

    # LLM
    GOOGLE_API_KEY: str = os.environ.get("GOOGLE_API_KEY", "")
    GEMINI_MODEL: str = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")

    # CORS — comma-separated list of allowed origins (e.g. local Vite dev server)
    CORS_ORIGINS: list[str] = _csv_list(
        os.environ.get("CORS_ORIGINS", "http://localhost:5173")
    )

    # Gemini free-tier rate-limit references used for the usage meters.
    TPM_LIMIT: int = int(os.environ.get("TPM_LIMIT", "1000000"))
    RPM_LIMIT: int = int(os.environ.get("RPM_LIMIT", "60"))
    RPD_LIMIT: int = int(os.environ.get("RPD_LIMIT", "1500"))


settings = Settings()
