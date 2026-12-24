# 📚 DocuChat-AI

[![CI](https://github.com/KshitijMittal/DocuChat-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/KshitijMittal/DocuChat-AI/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/KshitijMittal/DocuChat-AI/branch/main/graph/badge.svg)](https://codecov.io/gh/KshitijMittal/DocuChat-AI)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A multi-tenant **Retrieval-Augmented Generation (RAG)** platform for chatting with PDFs. DocuChat-AI combines hybrid search (vector + keyword, fused with Reciprocal Rank Fusion) and Google Gemini to deliver accurate, **cited** answers — with per-user document isolation, conversation history, and a Bring-Your-Own-Key (BYOK) model for $0-infrastructure operation.

> Full product and technical specifications live in [`docs/`](docs/):
> PRD · TRD · Implementation Plan · App Flow · Backend Schema · UI/UX Brief.
> Design tokens and rationale are in [`DESIGN.md`](DESIGN.md).
> The v1.0.0 release checklist is in [`docs/release-v1.0.0.md`](docs/release-v1.0.0.md).

**Live demo:** https://docuchat-ai-np5s.onrender.com/ — deployed on Render Free (Docker) with Supabase + UptimeRobot keep-alive.

---

## ✨ Features

- **Hybrid Retrieval (RRF)** — pgvector semantic search + PostgreSQL full-text search, fused for high precision.
- **Parent-Child Chunking** — small child chunks for accurate retrieval, wrapped in parent context for the LLM.
- **Cited Answers** — inline `[1]` footnotes with clickable source excerpts (page + relevance score).
- **Multi-Tenancy** — Supabase Auth (email) + Row-Level Security isolate every user's documents and chats.
- **Conversation Persistence** — sidebar lists past chats; reopening restores the full transcript.
- **BYOK + Personas** — supply your own Gemini key; choose Formal/Friendly/Minimalist persona and Strict/Balanced/Creative reasoning.
- **Live Usage Meters** — TPM / RPM / RPD progress bars in the composer.
- **Zero-Cost Hosting** — Render Free (Docker) + Supabase free tier, kept awake by an UptimeRobot 5-minute ping.
- **Opt-in Observability** — Sentry stays completely off unless a DSN is configured; coverage is uploaded to Codecov in CI.

---

## 🧱 Tech Stack

| Component        | Technology                                                   |
| ---------------- | ------------------------------------------------------------ |
| Frontend         | React 18 + TypeScript + Vite + Tailwind CSS (hand-rolled UI) |
| Backend          | FastAPI (Python 3.11) — REST + SSE                           |
| LLM / Embeddings | Google Gemini (`gemini-3.5-flash-lite`, `gemini-embedding-001`)   |
| Database         | Supabase (PostgreSQL + pgvector + Storage)                   |
| PDF / Chunking   | PyMuPDF + LangChain text splitters                           |
| Streaming        | Server-Sent Events (SSE)                                     |
| Observability    | Optional Sentry (API, SPA, heartbeat cron) + Codecov         |
| Deployment       | Single Docker container → Render (Free web service)          |

---

## 🏗️ Architecture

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

Each request carries the user's Supabase JWT. The backend installs a
user-scoped Supabase client for the request so `auth.uid()`-scoped RLS enforces
isolation for documents, chunks, conversations, messages, and profiles.
`SUPABASE_SERVICE_KEY` is used only for the login profile upsert, admin cleanup,
and the heartbeat keep-alive.

---

## 🖼️ Screenshots

Fresh captures from the live Render deployment (`https://docuchat-ai-np5s.onrender.com/`, commit `956f5fa`) on 2026-12-24. Full provenance is recorded in [`docs/screenshots/SOURCES.md`](docs/screenshots/SOURCES.md).

| Landing — light | Landing — dark |
| --- | --- |
| ![Landing page, light theme](docs/screenshots/landing-light.png) | ![Landing page, dark theme](docs/screenshots/landing-dark.png) |

| Signed-in home | Cited answer + source panel — light |
| --- | --- |
| ![Signed-in home with document and suggestions](docs/screenshots/home-light.png) | ![Cited answer with source panel open, light theme](docs/screenshots/chat-cited-light.png) |

| Cited answer + source panel — dark | Settings — dark |
| --- | --- |
| ![Cited answer with source panel open, dark theme](docs/screenshots/chat-cited-dark.png) | ![Settings dialog, dark theme](docs/screenshots/settings-dark.png) |

| Mobile chat — dark | Mobile conversations drawer — dark |
| --- | --- |
| ![Mobile chat with cited answer and composer](docs/screenshots/mobile-chat.png) | ![Mobile conversations drawer open](docs/screenshots/mobile-drawer.png) |

---

## 🚀 Quick Start (local)

### 1. Configure environment
```bash
cp .env.sample .env
# Fill in: GOOGLE_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY
```
Every variable is documented in [`.env.sample`](.env.sample). Sentry and
Codecov settings are optional and have no effect when left empty.

### 2. Set up the database
In the Supabase SQL Editor, run **`sql/schema.sql`** then **`sql/fix_rpc.sql`**
(idempotent — safe to re-run; also creates the private `documents` Storage
bucket and its owner-only policy). Enable **Email** auth provider in
*Authentication → Providers*. For frictionless local signup, you may disable
"Confirm email" (or confirm via the sent link).

### 3. Backend
```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn api.main:app --reload --port 8000
```

### 4. Frontend (dev server, optional)
The API serves the built SPA from `/` once `frontend/dist` exists. To run
the React app with hot reload instead:
```bash
cd frontend
npm install
npm run dev            # http://localhost:5173 (talks to :8000 via CORS)
```
Open the served URL, sign up / log in, upload a PDF, and chat.

---

## 🐳 Docker (local parity with Render)

```bash
docker compose up --build
# → http://localhost:8000  (SPA + API on one port)
```
`docker-compose.yml` mirrors the Render deployment: one container running the
FastAPI backend, which serves the compiled SPA and the API on port 7860
(mapped to 8000 locally; Render injects `PORT`). Pass the same environment
variables as `.env`, including optional `SENTRY_DSN` / `VITE_SENTRY_DSN` if you
want observability.

---

## ☁️ Deploy to Render

1. Create a **Render** account (GitHub sign-in works) and choose **New → Web Service**.
2. Connect the `DocuChat-AI` repository and configure:
   - **Runtime**: Docker
   - **Plan**: Free
   - **Branch**: `main`
   - **Health Check Path**: `/health`
   - Do **not** set `PORT`; Render injects it and the `Dockerfile` binds to it.
3. Add environment variables (same names as `.env`):
   - required: `GOOGLE_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
     `SUPABASE_SERVICE_KEY`
   - optional: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), `CORS_ORIGINS`
   - optional observability: `SENTRY_DSN` (API), `VITE_SENTRY_DSN` (served
     to the SPA at runtime through `/config`, no rebuild needed)
4. Deploy and wait for the first build. `GET https://<service>.onrender.com/health`
   should return `{"status":"ok"}` and `/` should serve the SPA.
5. Update **Supabase → Authentication → URL Configuration**:
   - Site URL: `https://<service>.onrender.com`
   - Redirect URLs: add `https://<service>.onrender.com/**` (keep the localhost
     entries for local development)
   - In Google Cloud Console → OAuth client, add
     `https://<service>.onrender.com` to **Authorized JavaScript origins**
     (the Supabase callback URL stays the same).
6. Commit and push to `main`; Render redeploys automatically.

### Keep Render awake: UptimeRobot Free

Render Free spins down a web service after 15 minutes without inbound traffic,
and the next visit waits ~1 minute for a cold start. An external monitor pings
`/health` every 5 minutes so that never happens.

1. Create a free account at [uptimerobot.com](https://uptimerobot.com)
   (no card required).
2. **+ Add New Monitor** → Monitor Type **HTTP(s)**.
3. Friendly name: `DocuChat-AI`; URL: `https://<service>.onrender.com/health`.
4. Monitoring Interval: **5 minutes**; leave other settings at their defaults.
5. Save, then confirm the monitor reports **Up** within a few minutes.
6. Keep only this one free web service in the Render workspace: 750 free
   instance hours/month is just enough for one service awake 24/7 (~744 hours
   in a 31-day month). Hitting the cap suspends free services until the next
   month.

Render may still restart a free instance at any time and labels free instances
non-production. Data lives in Supabase, so a restart only resets in-memory
usage meters.

### Heartbeat for Supabase (GitHub Actions)

Free Supabase projects pause after ~7 days without activity.
`.github/workflows/heartbeat.yml` runs `heartbeat/pulse.py` every 6 hours to
touch Supabase and optionally ping `APP_URL/health` (too infrequent to keep
Render awake; UptimeRobot does that). Add repository secrets `SUPABASE_URL`,
`SUPABASE_SERVICE_KEY`, and optionally `APP_URL`, `SENTRY_DSN` plus variable
`SENTRY_CRON_MONITOR`. GitHub disables scheduled workflows in a public repo
after 60 days without repository activity; run the workflow manually
(`workflow_dispatch`) to re-enable it.

### Optional: Sentry and Codecov
- **Sentry** — leave both DSNs unset and no Sentry code path initialises or
  makes a network request. Set `SENTRY_DSN` for the API and heartbeat, and
  `VITE_SENTRY_DSN` for the browser bundle. The SPA fetches `/config` at runtime;
  a build-time `VITE_SENTRY_DSN` is also honoured.
- **Codecov** — enable the repository on codecov.io; CI uploads
  `coverage.xml` (backend) and `frontend/coverage/lcov.info` (frontend) with
  `fail_ci_if_error: false`, so upload failures never block a build.

---

## 🗂️ Project Layout

```
api/                   FastAPI backend (auth, documents SSE, chat SSE, CRUD, usage)
  routers/             per-resource route modules
  services/            rag pipeline bridge + usage tracker
  main.py              app factory, CORS, /health, /config, SPA static serving
rag/                   chunker · embedder · retriever (RRF) · generator · test_pipeline
db/                    Supabase clients (admin + per-request user-scoped) and CRUD
frontend/              React + Vite + TypeScript SPA (src/, index.html, configs)
sql/                   schema.sql (idempotent DDL + RPCs + RLS) and fix_rpc.sql
heartbeat/             pulse.py Supabase keep-alive pinger (+ optional app ping and Sentry cron monitor)
docs/                  Product/technical specs, release notes, review verdict, screenshots
    Implementation Plan.md  Roadmap + production handover checklist
    review-verdict.md      Design and quality finish review
    release-v1.0.0.md      v1.0.0 release checklist and notes
    screenshots/SOURCES.md Screenshot provenance
```

---

## 🔒 Privacy & Multi-Tenancy

Every request carries the user's Supabase JWT (`Authorization: Bearer`). The
backend installs a user-scoped Supabase client so `auth.uid()`-scoped Row-Level
Security enforces isolation at the database. The `SUPABASE_SERVICE_KEY` is used
only for the profile upsert at login, admin cleanup, and the heartbeat. BYOK
keys are stored per user in `profiles` and never exposed back to the browser.
Sentry is opt-in and sends errors only to the DSN you configure.

---

## ⚠️ Known Limits

- **Single model** — the backend is Gemini-only. The composer shows the fixed
  `gemini-3.5-flash-lite` label; there is no model picker. BYOK accepts Gemini keys only.
- **PDF only, 50 MB max, no OCR** — image-only/scanned PDFs with no extractable
  text are rejected with a clear error rather than OCR'd.
- **Usage meters are approximate and in-process** — TPM/RPM/RPD are display-only
  estimates (~4 chars/token) kept in memory; they reset on container restart and
  are not shared across replicas. Google's API enforces the real quota.
- **Conversation list has no server-side pagination or search** — the sidebar
  loads the user's conversations and filters client-side.
- **Pins are browser-local** — pinning a conversation is stored in
  `localStorage`, so it does not sync across devices.
- **Screen-reader streaming** — the live region announces retrieval, streaming
  status, and the final answer once; individual streamed tokens are not announced.
- **Free-tier cold starts** — Render Free sleeps after 15 minutes idle; the
  UptimeRobot 5-minute monitor prevents this while it stays enabled. Render may
  still restart a free instance at any time.
- **Render Free limits** — 750 instance hours per workspace per month (~744
  hours for one service awake 24/7), 512 MB RAM / 0.1 CPU, ephemeral disk, no
  free automatic Supabase backups. Free instances are not intended for
  production.
- **Observability is opt-in** — without DSNs there is no Sentry error reporting
  or cron-monitor visibility. The Supabase heartbeat needs repository secrets
  to run.
- **Mobile is for re-reading** — the primary workflow (upload, configure, long
  sessions) targets a laptop; mobile supports the drawer, source sheet, and chat.

---

## 🧪 Quality Gates

Run locally before shipping:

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

All of the above run in CI on every push and pull request — see
[`.github/workflows/ci.yml`](.github/workflows/ci.yml). Coverage is uploaded to
Codecov when the repository is enabled there.

---

## 📄 License

MIT — see [`LICENSE`](LICENSE). Copyright (c) 2026 Kshitij Mittal.
