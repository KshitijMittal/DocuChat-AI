# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Three confirmed personas (from `docs/PRD.md`), all working alone at a laptop with
a document open beside the app:

- **The Researcher** — reading papers, needs citation-heavy, deep answers.
- **The Professional** — pulling clauses out of contracts and figures out of
  reports, needs speed and precision.
- **The Casual Learner** — summarising books and manuals, wants a plain answer.

The primary job in every case: *"I have a PDF and a question; give me the answer
and show me where it came from."* Secondary job: keep the thread of several
documents and several questions across sessions.

Most usage is a single continuous sitting, often in the evening, on a laptop.
Mobile use is real but light: re-reading an answer and following a citation.

## Product Purpose

DocuChat-AI is a retrieval-augmented chat over the user's own PDFs. It extracts,
chunks, embeds and stores documents in pgvector, retrieves with hybrid search
(vector + full-text) fused by Reciprocal Rank Fusion, and streams a Gemini answer
whose sentences carry `[1]`-style footnotes mapped to real page excerpts.

Success: the user trusts the answer because they can check it in two clicks, and
they come back to the same document set next week.

## Positioning

Answers are *auditable*. Every claim carries a footnote to a specific page and a
relevance score; the source panel shows the retrieved excerpt. The hybrid
retrieval (RRF over pgvector + Postgres FTS) is the mechanism a plain
"chat with PDF" wrapper does not have. Per-user Row-Level Security means the
corpus is private by construction, not by promise.

## Operating Context

- A PDF, 10–200 pages, uploaded per conversation (max 50 MB).
- Ingestion is asynchronous and visible: extract → chunk → embed → store →
  initialise RAG. It is the first thing a new user waits through.
- Answers stream token-by-token over SSE; retrieval may finish after the first
  tokens arrive.
- Usage is metered live: TPM / RPM / RPD against Gemini free-tier limits.
- Users may run on the owner's key (rate-limited) or supply their own (BYOK).
- Deployed as one Docker container on Render (Free web service), kept awake by
  an UptimeRobot monitor pinging `/health` every 5 minutes; a GitHub Actions
  heartbeat keeps the free Supabase DB from pausing.

## Capabilities and Constraints

Confirmed: conversation list with rename / pin / delete (pins in `localStorage`),
document library with page and chunk counts, delete, BYOK key verification,
reasoning (Strict / Balanced / Creative) and persona (Formal / Friendly /
Minimalist) controls, live usage meters, light and dark themes.

Constraints: SSE only (no websockets), no server-side search or pagination on the
conversation list, one model family (Gemini), 50 MB uploads, the whole thing must
run in a free-tier container.

Undecided, not to be invented: pricing, customer logos, testimonials,
benchmarks, or a multi-model story. The backend is Gemini-only today.

## Brand Commitments

Name: **DocuChat AI**. Voice: direct, specific, quiet. It states what happened and
what to do next; it does not congratulate the user or use exclamation marks.
Terminology is fixed: *conversation*, *document*, *source*, *page*, *chunk*,
*session budget* (TPM/RPM/RPD).

No logo asset exists. The mark is typographic.

## Evidence on Hand

- `docs/PRD.md`, `docs/TRD.md`, `docs/App Flow.md`, `docs/Backend Schema.md`,
  `docs/UI_UX_Brief.md`, `docs/Implementation Plan.md`.
- Real data shapes in `frontend/src/lib/types.ts` (`Source.score`, `page_num`,
  `total_pages`, `total_chunks`, `Usage`).
- No screenshots, no testimonials, no logo files. Future work must not fabricate
  any of these.

## Product Principles

1. **The citation is the product.** Never let the answer outrun its evidence.
2. **Measure, don't decorate.** Pages, chunks, scores, tokens and limits are the
   content; show them precisely, never as ornament.
3. **State is always legible.** Uploading, retrieving, streaming, failed — the
   user can always name what the app is doing right now.
4. **Quiet by default.** The document is the loudest thing on screen.
5. **Nothing blocking a first answer.** Every prompt that interrupts (key,
   preferences, login) is deferrable.

## Accessibility & Inclusion

`docs/UI_UX_Brief.md` §6 is binding: interactive targets ≥ 40×40 px, body
contrast ≥ 4.5:1, keyboard-complete (Enter sends, Shift+Enter newlines, `/`
focuses the composer, Esc closes layers), and `prefers-reduced-motion` disables
non-essential motion.
