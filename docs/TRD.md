# Technical Requirements Document (TRD) - DocuChat-AI

## 1. System Architecture
DocuChat-AI is a modular, asynchronous RAG web application. It separates a
**React single-page frontend** from a **FastAPI (Python) backend service layer**
that wraps the RAG engine in `rag/` and the database layer in `db/`.

### 1.1 Core Tech Stack
- **Frontend**: React 18 + TypeScript, built with Vite; styled with Tailwind CSS and Radix primitives.
- **Backend**: FastAPI (Python 3.11) exposing REST + SSE; wraps `rag/` (embedder, retriever, generator, chunker) and `db/` (Supabase CRUD).
- **LLM/Embeddings**: Google Gemini API (`gemini-3.5-flash-lite` by default, `gemini-embedding-001` embeddings; chat model overridable via `GEMINI_MODEL`). BYOK supported.
- **Database**: Supabase (PostgreSQL + pgvector) with Row-Level Security.
- **Processing**: PyMuPDF (text extraction) + LangChain text splitters (parent-child chunking).
- **Streaming**: Server-Sent Events (SSE) over HTTP for token streaming and live ingestion progress.
- **Deployment**: Single Docker container on Render (Free web service), serving the built SPA *and* the API on one port.

### 1.2 Request Flow
```
React SPA ──HTTPS──> FastAPI (/api/*)
                     ├── Auth: Supabase JWT in `Authorization: Bearer`
                     ├── /auth/login, /auth/signup
                     ├── /documents/upload   (PDF → chunks → embeddings → pgvector)
                     ├── /api/chat  (SSE: retrieve → stream → cite)
                     ├── /conversations/*    (CRUD + rename/pin)
                     ├── /profile (BYOK), /usage (TPM/RPM/RPD)
                     └── /health             (monitor target)
```

## 2. RAG Pipeline & Data Strategy

### 2.1 Processing (Asynchronous)
- **Text Extraction**: `fitz` (PyMuPDF) for high-performance PDF parsing.
- **Chunking Logic**: Parent-Child strategy.
  - **Child Chunks**: ~256 tokens, embedded and searched for precise semantic match.
  - **Parent Reference**: ~512 tokens, sent to the LLM as broader context.
  - Together they solve the precision-vs-context trade-off.

### 2.2 Hybrid Search (Reciprocal Rank Fusion - RRF)
To ensure maximum accuracy, the system executes two parallel queries:
1. **Vector Search**: Semantic similarity using `pgvector`.
2. **Keyword Search**: Exact match via PostgreSQL Full-Text Search.
- **RRF Integration**: Results are combined using Reciprocal Rank Fusion to produce a weighted, final ranking without manual parameter tuning.

## 3. Infrastructure & Deployment

### 3.1 Docker Strategy
- **Single container**: FastAPI serves the compiled React `dist/` as static files on the same port as the API. Multi-stage build (Node builds the frontend; Python runs the backend).
- **Single port**: FastAPI reads `PORT` (defaults to 7860 locally/compose; Render injects its own).
- **Result**: Optimized build and cold-start times on Render.

### 3.2 Hosting & Sustainability
- **Render (Free web service)**: Primary hosting environment. Docker runtime, 512 MB RAM / 0.1 CPU, ephemeral filesystem, 750 free instance hours per workspace per month. Free web services spin down after 15 minutes without inbound traffic.
- **Keep-alive (UptimeRobot Free)**: An external HTTP(s) monitor pings `/health` every 5 minutes. Inbound traffic inside the idle window prevents Render spin-down; one always-awake service uses ~744 of the 750 monthly hours.
- **Supabase heartbeat (GitHub Actions)**: `.github/workflows/heartbeat.yml` runs `heartbeat/pulse.py` every 6 hours to touch Supabase so its free-tier DB does not pause, and optionally ping `/health` and send a Sentry cron check-in. It is not frequent enough to keep Render awake.
- **Cold-Start Mitigation**: 5-minute external ping avoids idle spin-down; lazy client initialization; client-side SSE auto-reconnect. Render may still restart a free instance at any time.

## 4. Security & Privacy

### 4.1 Authentication
- **Authentication**: Supabase Auth (email/password) via FastAPI `/auth/login` plus first-use auto-signup. Google sign-in is also supported in the SPA.
- Supabase returns a JWT + refresh token. The React app keeps both in `localStorage` (`lib/token.ts`) and sends the access token as `Authorization: Bearer`, refreshing transparently when it is near expiry. `localStorage` is readable by any script on the origin, so a stored XSS could exfiltrate the session; the SPA mitigates this by never rendering model output as raw HTML.
- FastAPI verifies the JWT (via Supabase) before every tenant-scoped call, then constructs an anon Supabase client authenticated with the user's session so RLS enforces `auth.uid()` isolation.

### 4.2 Multi-Tenancy
- Row-Level Security (RLS) policies enforce user-scoped data access (unchanged from prior design).
- Documents, chunks, conversations, and messages are isolated per `user_id`.
- BYOK key resolved per request from `profiles.custom_gemini_key`, falling back to the owner `GOOGLE_API_KEY`.

### 4.3 BYOK (Bring Your Own Key)
- Users may supply their own Gemini API key via the Settings panel (React).
- Keys stored in Supabase `profiles.custom_gemini_key`.
- Falls back to owner's key when user key absent.

## 5. Performance Constraints
- **Embedding Batches**: 20 chunks per batch by default, paced by a per-key token bucket (90 input texts/minute by default). `GEMINI_EMBED_BATCH_SIZE` and `GEMINI_EMBED_REQUESTS_PER_MINUTE` override these.
- **Retry Strategy**: Exponential backoff up to 5 attempts for transient API failures.
- **Context Window**: Last 6 conversation messages included for follow-up awareness.

## 6. Monitoring & Observability
- Structured logging via Python `logging` module.
- Health-check endpoint `/health` for the UptimeRobot monitor and heartbeat pinger.
- Errors are returned as SSE `event: error` frames to the client, which renders an error card.
