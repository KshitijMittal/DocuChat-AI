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
| Phase 4: Production HF Deployment | -> single Docker (SPA+API), heartbeat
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

### Phase 4: Production HF Deployment (The Release)
*   **Tasks**:
    *   Multi-stage `Dockerfile`: Node builds the SPA; Python serves SPA + API on one port.
    *   `docker-compose.yml` for local parity.
    *   `.dockerignore` to minimize build context.
    *   `sql/schema.sql` as the consolidated, idempotent DB setup script.
    *   Heartbeat cron-job pinging `/health` and Supabase (keeps HF service + DB awake) — `.github/workflows/heartbeat.yml`.
    *   README with architecture diagrams and a live demo link.
    *   Pre-deploy gate: `flake8` + `mypy` + `pytest` (backend), `tsc` + `vitest` (frontend).
*   **Checkpoint**: `docker compose up` locally mirrors the HF Space; CI passes; live URL responds.

---

## 2. Testing Strategy
- **Backend Unit**: `rag/test_pipeline.py` covers chunking, embedding, retrieval (mocked API clients).
- **Backend API**: FastAPI `TestClient` tests for auth, upload, documents, chat SSE, conversations, profile, usage.
- **Frontend**: `vitest` + React Testing Library for components (`Message`, `Composer`). No MSW — network calls are not mocked at the component level.
- **Pre-Deploy Gate**: lint + types + tests on both stacks; manual HF smoke test.

---

## 3. Silent Failover Architecture
- **Embedding Failures**: Tenacity retries with exponential backoff; SSE `error` event on exhaustion.
- **Search Failures**: Graceful "no sources" notice; chat history still loads.
- **Storage Upload Failures**: Logged and non-blocking; DB record still created.
- **DB Connection Loss**: Heartbeat recovers on next cron cycle; client shows a maintenance banner + retry.

---

## 4. Production Handover Checklist
- [ ] Multi-stage `Dockerfile` builds under 1GB and serves SPA + API on one port.
- [ ] `docker-compose.yml` runs locally with the same env vars as HF Secrets.
- [ ] `sql/schema.sql` applied to production Supabase project.
- [ ] RLS policies verified with cross-user query attempts.
- [ ] Heartbeat cron active and logging pings to `/health` (workflow added; needs the secrets below).
- [ ] `README.md` includes live demo link and architecture diagram.
- [x] `flake8` + `mypy` + `pytest` pass (backend); `tsc` + `vitest` pass (frontend).
- [ ] Secrets set in HF Space: `GOOGLE_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, `GEMINI_MODEL`.

Everything still unticked requires the production Supabase project and the HF
Space; it cannot be completed from a local checkout.
