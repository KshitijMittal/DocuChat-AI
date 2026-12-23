"""
DocuChat-AI FastAPI backend.

Serves the RAG API (auth, ingestion, streaming chat, conversations, profile,
usage) and — in production — the compiled React SPA from ``frontend/dist``.

Run locally (API only):  uvicorn api.main:app --reload --port 8000
"""

from __future__ import annotations

import os

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

# Load .env before importing config, which snapshots os.environ at import time.
load_dotenv()

from api.config import settings  # noqa: E402
from api.routers import auth, chat, conversations, documents, profile, usage  # noqa: E402


def init_sentry() -> bool:
    """Enable error reporting only when SENTRY_DSN is configured."""
    dsn = os.environ.get("SENTRY_DSN", "").strip()
    if not dsn:
        return False
    import sentry_sdk

    sentry_sdk.init(dsn=dsn, traces_sample_rate=0.1)
    return True


init_sentry()

app = FastAPI(
    title="DocuChat AI API",
    description="RAG chatbot API — hybrid retrieval + cited streaming answers.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(documents.router)
app.include_router(chat.router)
app.include_router(conversations.router)
app.include_router(profile.router)
app.include_router(usage.router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/config")
def public_config() -> dict:
    # Sentry DSNs are public client identifiers; the SPA fetches this at
    # runtime so HF Spaces secrets work without rebuilding the image.
    return {"sentry_dsn": os.environ.get("VITE_SENTRY_DSN", "").strip()}


# ──────────────────────────────────────────────
# Serve the compiled SPA (production / HF Spaces)
# ──────────────────────────────────────────────
_DIST = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
if os.path.isdir(_DIST):
    app.mount("/", StaticFiles(directory=_DIST, html=True), name="spa")
