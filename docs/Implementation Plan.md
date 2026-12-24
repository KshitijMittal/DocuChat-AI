# Implementation Plan - DocuChat-AI

This document outlines the development roadmap, testing strategy, silent
failover architecture, and production handover checklist for the **React SPA +
FastAPI** architecture (replacing the prior Chainlit build).

---

## 1. Development Phases & Milestones

```
+-----------------------------------+
| Phase 1: Local Core RAG Pipeline  | -> (DONE) chunking, embeddings, RRF
+-----------------------------------+
                  |
                  v
+-----------------------------------+
| Phase 2: FastAPI Service + SSE    | -> auth, upload, /api/chat stream, CRUD
+-----------------------------------+
                  |
                  v
+-----------------------------------+
| Phase 3: React Frontend (SPA)     | -> login, sidebar, composer, chat, theme
+-----------------------------------+
                  |
                  v
+-----------------------------------+
| Phase 4: Production Render Deployment | -> single Docker (SPA+API), UptimeRobot keep-alive
+-----------------------------------+
```

### Phase 1: Local Core RAG Pipeline (The Engine) — COMPLETE
*   **Tasks**:
    *   Python virtual environment + `.env` handling.
    *   PDF text extraction in `rag/chunker.py` using PyMuPDF.
    *   Parent-Child chunking logic.
    *   `rag/embedder.py` with Google Gemini API integrations.
*   **Checkpoint**: `python rag/test_pipeline.py` parses, embeds, and displays a sample PDF's chunking structure (21 tests passing).

### Phase 2: FastAPI Service Layer + SSE (The Backend)
*   **Tasks**:
    *   Refactor `db/database.py` so the user Supabase client is built from a JWT (no `cl.user_session`).
    *   Build `api/main.py`: FastAPI app, CORS, serve SPA static, mount routers.
    *   **Auth router**: `/auth/login`, `/auth/signup` (Supabase email + first-use auto-signup), JWT-verification dependency.
    *   **Documents router**: `/documents/upload` (PDF → chunks → embeddings → pgvector) with SSE progress.
    *   **Chat router**: `/api/chat` SSE — retrieve (RRF) → stream Gemini tokens → persist messages → emit citations.
    *   **Conversations router**: list / create / rename / delete (wraps `db/crud.py`). Pinning is client-side (`localStorage`), so it has no endpoint.
    *   **Profile router**: GET/PUT BYOK key.
    *   **Usage router**: GET TPM/RPM/RPD (rolling-window counters).
    *   **Health**: `/health`.
*   **Checkpoint**: FastAPI `TestClient` tests for each endpoint pass; SSE chat streams against a mocked Gemini. (Done — see `api/test_api.py`, `api/test_chat.py`, `api/test_documents.py`.)

### Phase 3: React Frontend (SPA) (The Interface)
*   **Tasks**:
    *   Vite + React + TypeScript scaffold; Tailwind (components are hand-rolled — no shadcn/ui).
    *   Login modal shown on demand (signed-out users can browse; auth is required to chat or upload); token storage; fetch client with Bearer interceptor and transparent refresh.
    *   App shell: left sidebar (New Chat, conversation list with rename/pin/delete, settings gear docked at bottom), center chat, right collapsible source panel, top bar with one-click theme toggle.
    *   Composer: ➕ upload, live TPM/RPM/RPD meters, send/stop.
    *   Chat: SSE consumption, streaming render, `[1]` footnotes (rehype transform, no raw HTML), source chips → side panel.
    *   Two panels: **Preferences** (BYOK, Reasoning, Persona) and **Settings** (profile, sign out, document library with delete). No clear-chat danger zone.
*   **Checkpoint**: Browser E2E — login → upload → streamed cited chat → switch conversations cleanly.

### Phase 4: Production Render Deployment (The Release)
*   **Tasks**:
    *   Multi-stage `Dockerfile`: Node builds the SPA; Python serves SPA + API on one port (`PORT`, default 7860).
    *   `docker-compose.yml` for local parity.
    *   `.dockerignore` to minimize build context.
    *   `sql/schema.sql` as the consolidated, idempotent DB setup script.
    *   UptimeRobot Free external HTTP(s) monitor pinging `/health` every 5 minutes (keeps the Render Free service awake) — configured in UptimeRobot, no repo code.
    *   Heartbeat cron-job pinging `/health` and touching Supabase (keeps the free DB awake) — `.github/workflows/heartbeat.yml`.
    *   README with architecture diagrams and a live demo link.
    *   Pre-deploy gate: `flake8` + `mypy` + `pytest` (backend), `tsc` + `vitest` (frontend).
*   **Checkpoint**: `docker compose up` locally mirrors the Render Docker service; CI passes; live URL responds.

---

## 2. Testing Strategy
- **Backend Unit**: `rag/test_pipeline.py` covers chunking, embedding, retrieval (mocked API clients).
- **Backend API**: FastAPI `TestClient` tests for auth, upload, documents, chat SSE, conversations, profile, usage, plus observability gating (`api/test_observability.py`, `heartbeat/test_pulse.py`).
- **Frontend**: `vitest` + React Testing Library + `user-event` for components and dialogs (`Composer`, `Landing`, `Message`, `Sidebar`, `SettingsPanel`, `SourcePanel`, `ModelMenu`, `ChatView`, `Home`, `dialogs`, `sentry`). API calls are mocked with `vi.mock`; no MSW.
- **Pre-Deploy Gate**: lint + types + tests on both stacks; manual Render smoke test.

---

## 3. Silent Failover Architecture
- **Embedding Failures**: Tenacity retries with exponential backoff; SSE `error` event on exhaustion.
- **Search Failures**: Graceful "no sources" notice; chat history still loads.
- **Storage Upload Failures**: Logged and non-blocking; DB record still created.
- **DB Connection Loss**: Heartbeat recovers on next cron cycle; client shows a maintenance banner + retry.

---

## 4. Production Handover Checklist
- [ ] Multi-stage `Dockerfile` builds under 1GB and serves SPA + API on one port.
  *Evidence: multi-stage `Dockerfile` exists (Node build → Python serve on
  `PORT`, default 7860) and now binds to Render's injected `PORT`; image
  build/size not yet measured because the Docker daemon was unavailable.
  Awaits the Docker Desktop gate.*
- [ ] `docker-compose.yml` runs locally with the same env vars as Render.
  *Evidence: `docker-compose.yml` mirrors the Render env vars and now forwards
  optional `SENTRY_DSN`, `VITE_SENTRY_DSN`, `SENTRY_CRON_MONITOR`; not yet run
  because the Docker daemon was unavailable.*
- [x] `sql/schema.sql` applied to production Supabase project.
  *Evidence: confirmed applied together with `sql/fix_rpc.sql` (email
  confirmation disabled) and the schema includes the `documents` bucket + RLS
  policies. Live re-verification was blocked because the `SUPABASE_URL` in
  `.env` returned NXDOMAIN on 2026-12-22; re-check on the live project.*
- [ ] RLS policies verified with cross-user query attempts.
  *Evidence: a two-user proof script was prepared (documents, conversations,
  messages, storage, and API access as user A against user B's rows) but could
  not run because the configured Supabase host did not resolve. Awaits live
  project access.*
- [ ] UptimeRobot monitor pings `/health` every 5 minutes and GitHub heartbeat cron keeps Supabase awake.
  *Evidence (2026-12-24): Render service is live and the GitHub Actions
  `Heartbeat - keep Supabase awake` run #1 completed green (Supabase DB ping +
  app `/health` ping). UptimeRobot monitor setup is documented in README;
  confirm the monitor is active in UptimeRobot.*
- [x] `README.md` includes live demo link and architecture diagram.
  *Evidence (2026-12-24): README links the live service at
  `https://docuchat-ai-np5s.onrender.com/`, embeds all eight live screenshots with
  provenance in `docs/screenshots/SOURCES.md`, and includes the Mermaid
  architecture diagram.*
- [x] `flake8` + `mypy` + `pytest` pass (backend); `tsc` + `vitest` pass (frontend).
  *Evidence (2026-12-22): flake8 `api/ rag/ db/` 0 issues; mypy success (30
  files); pytest **56 passed**; `npm run typecheck` clean; vitest **43 passed**
  (11 files); `npm run build` succeeded. CI runs the same via `.github/workflows/ci.yml`.*
- [x] Secrets set in Render: `GOOGLE_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, `GEMINI_MODEL`.
  *Evidence (2026-12-24): the four required secrets are set on the Render
  `docuchat-ai` service; `GEMINI_MODEL` is optional and uses the code default
  (`gemini-3.5-flash-lite`). `/config` reports the Supabase URL and anon key.*

Remaining unticked items require a Docker daemon (local compose/image-size
check), the live two-user RLS proof, and confirmation that the UptimeRobot
monitor is active. See `docs/release-v1.0.0.md` for the ordered gate runbook and
`docs/review-verdict.md` for the finish review.
