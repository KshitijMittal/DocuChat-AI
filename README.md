# DocuChat-AI

[![CI](https://github.com/KshitijMittal/DocuChat-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/KshitijMittal/DocuChat-AI/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/KshitijMittal/DocuChat-AI/branch/main/graph/badge.svg)](https://codecov.io/gh/KshitijMittal/DocuChat-AI)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A multi-tenant RAG application for asking questions about your own PDFs.
DocuChat-AI extracts, chunks, embeds and stores documents in Supabase pgvector,
retrieves with hybrid search (vector + full-text, fused with Reciprocal Rank
Fusion), and streams Gemini answers with page-level citations.

**Live demo:** https://docuchat-ai-np5s.onrender.com

Product and technical docs live in [`docs/`](docs/): PRD, TRD, App Flow,
Backend Schema, and UI/UX Brief. Design tokens and rationale are in
[`DESIGN.md`](DESIGN.md); product context is in [`PRODUCT.md`](PRODUCT.md).

## Features

- **Hybrid retrieval**: pgvector semantic search and PostgreSQL full-text search,
  merged with Reciprocal Rank Fusion.
- **Parent-child chunking**: small child chunks for retrieval, larger parent
  chunks for model context.
- **Cited answers**: inline `[1]` footnotes link to source excerpts with page
  numbers and relevance scores.
- **Multi-tenancy**: Supabase Auth with Row-Level Security isolates each user's
  documents, chunks, conversations, and messages.
- **Conversation history**: persistent chat threads with rename, pin, and delete.
- **BYOK and response controls**: bring your own Gemini key, and choose persona
  (Formal, Friendly, Minimalist) and reasoning level (Strict, Balanced, Creative).
- **Usage meters**: live TPM, RPM, and RPD estimates in the composer.
- **Low-cost deployment**: single Docker container on Render Free, Supabase free
  tier, and an external keep-alive ping.
- **Optional observability**: Sentry only initializes when a DSN is configured;
  CI uploads coverage to Codecov.

## Tech stack

| Component         | Technology                                                   |
| ----------------- | ------------------------------------------------------------ |
| Frontend          | React 18, TypeScript, Vite, Tailwind CSS, Radix primitives   |
| Backend           | FastAPI (Python 3.11), REST + SSE                             |
| LLM / Embeddings  | Google Gemini (`gemini-3.5-flash-lite`, `gemini-embedding-001`) |
| Database          | Supabase (PostgreSQL + pgvector + Storage)                   |
| PDF / Chunking    | PyMuPDF, LangChain text splitters                            |
| Streaming         | Server-Sent Events (SSE)                                     |
| Observability     | Optional Sentry (API, SPA, heartbeat) and Codecov            |
| Deployment        | Single Docker container on Render Free                       |

## Architecture

```mermaid
flowchart LR
    Browser["React SPA<br/>(Vite build)"] -->|"REST + SSE<br/>Bearer JWT"| API["FastAPI<br/>single container"]
    Browser -.->|"GET /config"| API
    API -->|"Auth / JWT"| Auth["Supabase Auth"]
    API -->|"user-scoped client<br/>(RLS)"| DB[("Supabase Postgres<br/>pgvector + FTS")]
    API -->|"upload / download"| Storage[("Supabase Storage")]
    API -->|"embed + generate"| Gemini["Google Gemini API"]
    API -. "optional errors" .-> Sentry["Sentry"]
    Browser -. "optional errors" .-> Sentry
    UR["UptimeRobot Free<br/>5-minute monitor"] -->|"GET /health"| API
    HB["GitHub Actions<br/>heartbeat cron (6 h)"] -->|"/health"| API
    HB -->|"keep-alive"| DB
    HB -. "optional cron monitor" .-> Sentry
```

Each request carries the user's Supabase JWT. The backend creates a
user-scoped Supabase client for the request, so `auth.uid()` policies enforce
isolation for documents, chunks, conversations, messages, and profiles.
`SUPABASE_SERVICE_KEY` is limited to the login profile upsert, admin cleanup,
and the heartbeat keep-alive.

## Screenshots

Captured from the live deployment on 2026-12-24.

| Landing, light | Landing, dark |
| --- | --- |
| ![Landing page, light theme](docs/screenshots/landing-light.png) | ![Landing page, dark theme](docs/screenshots/landing-dark.png) |

| Signed-in home | Cited answer and source panel, light |
| --- | --- |
| ![Signed-in home with document and suggestions](docs/screenshots/home-light.png) | ![Cited answer with source panel open, light theme](docs/screenshots/chat-cited-light.png) |

| Cited answer and source panel, dark | Settings, dark |
| --- | --- |
| ![Cited answer with source panel open, dark theme](docs/screenshots/chat-cited-dark.png) | ![Settings dialog, dark theme](docs/screenshots/settings-dark.png) |

| Mobile chat, dark | Mobile conversations drawer, dark |
| --- | --- |
| ![Mobile chat with cited answer and composer](docs/screenshots/mobile-chat.png) | ![Mobile conversations drawer open](docs/screenshots/mobile-drawer.png) |

## Local setup

### 1. Environment

```bash
cp .env.sample .env
```

Set `GOOGLE_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and
`SUPABASE_SERVICE_KEY`. Optional variables, including Sentry and Codecov
settings, are documented in [`.env.sample`](.env.sample).

### 2. Database

In the Supabase SQL Editor, run `sql/schema.sql` and then `sql/fix_rpc.sql`.
Both are idempotent. The schema creates the tables, RPC functions, private
`documents` Storage bucket, and owner-only Storage policies.

Enable the Email auth provider under Authentication > Providers. For local
signup without email confirmation, disable "Confirm email" or follow the
confirmation link sent by Supabase.

### 3. Backend

```bash
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn api.main:app --reload --port 8000
```

### 4. Frontend

The API serves the built SPA from `frontend/dist` when it exists. For hot reload:

```bash
cd frontend
npm install
npm run dev    # http://localhost:5173, connects to the API on :8000
```

Open the app, sign in or sign up, upload a PDF, and ask a question.

## Run with Docker

```bash
docker compose up --build
# http://localhost:8000
```

`docker-compose.yml` mirrors the Render setup: one container runs FastAPI and
serves the compiled SPA and API on the same port. Supply the same environment
variables as `.env`, including `SENTRY_DSN` or `VITE_SENTRY_DSN` if you want
observability.

## Deployment

### Render

1. Create a Render account and choose **New > Web Service**.
2. Connect the repository and configure:
   - Runtime: Docker
   - Plan: Free
   - Branch: `main`
   - Health check path: `/health`
3. Add the required environment variables (`GOOGLE_API_KEY`, `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`). Optional: `GEMINI_MODEL`
   (defaults to `gemini-3.5-flash-lite`), `CORS_ORIGINS`, `SENTRY_DSN`, and
   `VITE_SENTRY_DSN`. Do not set `PORT`; Render injects it.
4. Deploy and verify that `/health` returns `{"status":"ok"}` and `/` serves
   the SPA.
5. In Supabase Authentication > URL Configuration, set the Site URL to
   `https://<service>.onrender.com` and add `https://<service>.onrender.com/**`
   to Redirect URLs. In Google Cloud Console, add the same origin to the OAuth
   client's Authorized JavaScript origins.
6. Push to `main` to redeploy.

Render Free sleeps after 15 minutes without inbound traffic. An UptimeRobot
HTTP monitor pinging `/health` every 5 minutes keeps it awake. Check
`/health` after setup and keep the monitor interval at 5 minutes. A single
always-awake service uses roughly 744 of the 750 free instance hours per
workspace each month.

### Supabase heartbeat

`.github/workflows/heartbeat.yml` runs `heartbeat/pulse.py` every 6 hours to
touch Supabase so the free database does not pause. Add repository secrets
`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and optionally `APP_URL`, `SENTRY_DSN`,
and the `SENTRY_CRON_MONITOR` variable. GitHub disables scheduled workflows in
public repositories after 60 days without activity; run the workflow manually
to re-enable it.

### Sentry and Codecov

Sentry is inactive unless `SENTRY_DSN`, `VITE_SENTRY_DSN`, or the cron
monitor DSN is set. The SPA reads `VITE_SENTRY_DSN` at build time and also
checks `/config` at runtime. For coverage, enable the repository on Codecov;
CI uploads `coverage.xml` and `frontend/coverage/lcov.info` with
`fail_ci_if_error: false`.

## Project layout

```
api/            FastAPI app (routers, services, auth, usage tracking)
rag/            chunker, embedder, retriever (RRF), generator, tests
db/             Supabase clients and CRUD helpers
frontend/       React + Vite + TypeScript SPA
sql/            schema.sql (tables, RPCs, RLS) and fix_rpc.sql
heartbeat/      Supabase keep-alive cron script
docs/           PRD, TRD, App Flow, Backend Schema, UI/UX Brief, screenshots
```

## Security and privacy

Every request carries a Supabase JWT in `Authorization: Bearer`. The backend
installs a user-scoped Supabase client so Row-Level Security enforces tenant
isolation in the database. BYOK keys are stored per user in
`profiles.custom_gemini_key` and never returned to the browser. Sentry is
opt-in and reports only to the DSN you configure.

## Known limits

- Gemini is the only model provider. The composer shows the fixed
  `gemini-3.5-flash-lite` label; BYOK accepts Gemini keys only.
- PDF uploads are limited to 50 MB. Image-only or scanned PDFs are rejected
  because OCR is not implemented.
- Usage meters are approximate, in-process estimates (about 4 characters per
  token). They reset on restart and are not shared across replicas.
- The conversation list has no server-side pagination or search.
- Pinned conversations are stored in `localStorage` and do not sync across
  devices.
- Screen readers announce retrieval, streaming status, and the final answer,
  but not individual streamed tokens.
- Render Free may restart or sleep. The UptimeRobot monitor prevents idle
  sleeps while enabled; restarts reset only in-memory usage meters.
- Without Sentry DSNs there is no error reporting or heartbeat monitor history.
- Mobile supports the core reading and chat flow; longer upload and
  configuration sessions are designed for a laptop.

## Tests and checks

```bash
# Backend
flake8 api/ rag/ db/ --count --show-source --statistics
mypy api/ rag/ db/ --ignore-missing-imports
pytest -q --cov=api --cov=db --cov=rag --cov-report=term

# Frontend
cd frontend
npm run typecheck
npm run test:coverage
npm run build
```

These checks run in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) on
every push and pull request.

## License

MIT. See [`LICENSE`](LICENSE).
