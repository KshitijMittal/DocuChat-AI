# 📚 DocuChat-AI

A professional, multi-tenant **Retrieval-Augmented Generation (RAG)** platform for chatting with PDFs. DocuChat-AI combines hybrid search (vector + keyword, fused with Reciprocal Rank Fusion) and Google Gemini to deliver accurate, **cited** answers — with per-user document isolation, conversation history, and a Bring-Your-Own-Key (BYOK) model for $0-infrastructure operation.

> Architecture, phases, and schema are fully specified in [`docs/`](docs/):
> PRD · TRD · Implementation Plan · App Flow · Backend Schema · UI/UX Brief.

---

## ✨ Features

- **Hybrid Retrieval (RRF)** — pgvector semantic search + PostgreSQL full-text search, fused for high precision.
- **Parent-Child Chunking** — small child chunks for accurate retrieval, wrapped in parent context for the LLM.
- **Cited Answers** — inline `[1]` footnotes with clickable source excerpts (page + relevance score).
- **Multi-Tenancy** — Supabase Auth (email) + Row-Level Security isolate every user's documents and chats.
- **Conversation Persistence** — sidebar lists past chats; reopening restores the full transcript.
- **BYOK + Personas** — supply your own Gemini key; choose Formal/Friendly/Minimalist persona and Strict/Balanced/Creative reasoning.
- **Live Usage Meters** — TPM / RPM / RPD progress bars in the composer.
- **Zero-Cost Hosting** — Hugging Face Spaces + Supabase free tier, kept awake by a heartbeat pinger.

---

## 🧱 Tech Stack

| Component      | Technology                                      |
| -------------- | ----------------------------------------------- |
| Frontend       | React 18 + TypeScript + Vite + Tailwind CSS     |
| Backend        | FastAPI (Python 3.11) — REST + SSE              |
| LLM / Embeddings | Google Gemini (`gemini-3.6-flash`, `gemini-embedding-001`) |
| Database       | Supabase (PostgreSQL + pgvector)                |
| PDF / Chunking | PyMuPDF + LangChain text splitters              |
| Streaming      | Server-Sent Events (SSE)                         |
| Deployment     | Single Docker container → Hugging Face Spaces   |

---

## 🚀 Quick Start (local)

### 1. Configure environment
```bash
cp .env.sample .env
# Fill in: GOOGLE_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY
```

### 2. Set up the database
In the Supabase SQL Editor, run **`sql/schema.sql`** then **`sql/fix_rpc.sql`**
(idempotent — safe to re-run). Enable **Email** auth provider in
*Authentication → Providers*. For frictionless local signup, you may disable
"Confirm email" (or confirm via the sent link).

### 3. Backend
```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn api.main:app --reload --port 8000
```

### 4. Frontend (dev server, optional)
The API also serves the built SPA from `/` once `frontend/dist` exists. To run
the React app with hot reload instead:
```bash
cd frontend
npm install
npm run dev            # http://localhost:5173 (talks to :8000 via CORS)
```
Open the served URL, sign up / log in, upload a PDF, and chat.

---

## 🐳 Docker (local parity with HF)

```bash
docker compose up --build
# → http://localhost:8000  (SPA + API on one port)
```
`docker-compose.yml` mirrors the HF Space: one container running the FastAPI
backend, which serves the compiled SPA and the API on :7860 (the HF default,
mapped to :8000 on your machine).

---

## ☁️ Deploy to Hugging Face Spaces

1. Create a **Docker** Space.
2. Set the same secrets as your `.env` (`GOOGLE_API_KEY`, `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, optionally `GEMINI_MODEL`,
   `CORS_ORIGINS`).
3. Push the repo. The multi-stage `Dockerfile` builds the SPA, then launches
   `uvicorn api.main:app` automatically.

The free tier sleeps when idle. Run `heartbeat/pulse.py` on a schedule
(GitHub Action / cron) to ping `/health` (keeps the Space awake) and touch
Supabase (keeps the free DB from hibernating). The app is 100% free.

---

## 🗂️ Project Layout

```
api/                   FastAPI backend (auth, documents SSE, chat SSE, CRUD, usage)
  routers/             per-resource route modules
  services/            rag pipeline bridge + usage tracker
  main.py              app factory, CORS, /health, SPA static serving
rag/                   chunker · embedder · retriever (RRF) · generator · test_pipeline
db/                    Supabase clients (admin + per-request user-scoped) and CRUD
frontend/              React + Vite + TypeScript SPA (src/, index.html, configs)
sql/                   schema.sql (idempotent DDL + RPCs + RLS) and fix_rpc.sql
heartbeat/             pulse.py keep-alive pinger
docs/                  Full product/technical specifications
```

---

## 🔒 Privacy & Multi-Tenancy

Every request carries the user's Supabase JWT (`Authorization: Bearer`). The
backend installs a user-scoped Supabase client so `auth.uid()`-scoped Row-Level
Security enforces isolation at the database. The `SUPABASE_SERVICE_KEY` is used
**only** for the profile upsert at login.

---

## 🧪 Quality Gates

`flake8` (lint) + `mypy` (types) + `pytest` on the backend and `tsc`/`vitest`
on the frontend run in CI. See `.github/workflows/deploy.yml`.

---

## 📄 License

MIT — free for personal and commercial use.
