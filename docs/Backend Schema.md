# Backend Schema - DocuChat-AI

This document defines the canonical Supabase (PostgreSQL + pgvector) data model used by DocuChat-AI, including Row-Level Security and RPC search functions. It is the source of truth mirrored by `sql/schema.sql` and `db/models.py`.

---

## 1. Entity-Relationship Overview

```
auth.users (Supabase managed)
    │ 1:1
    ▼
profiles ──< documents ──< chunks (embedding: vector(768))
    │
    └──< conversations ──< messages (sources: jsonb)
```

- A user has one profile, many documents, many conversations.
- A document has many chunks (parent-child pairs).
- A conversation has many messages and references documents via `document_ids`.

---

## 2. Tables

### 2.1 `profiles`
One row per authenticated user; also stores the BYOK key.

| Column             | Type          | Notes                                    |
|--------------------|---------------|------------------------------------------|
| `id`               | `uuid` (PK)   | FK → `auth.users.id`, ON DELETE CASCADE  |
| `email`            | `text`        | NOT NULL                                 |
| `custom_gemini_key`| `text`        | BYOK key (nullable)                      |
| `created_at`       | `timestamptz` | DEFAULT `now()`                          |

### 2.2 `documents`

| Column         | Type          | Notes                              |
|----------------|---------------|------------------------------------|
| `id`           | `uuid` (PK)   | DEFAULT `gen_random_uuid()`        |
| `user_id`      | `uuid` (FK)   | → `profiles.id`, ON DELETE CASCADE |
| `filename`     | `text`        | NOT NULL                           |
| `storage_path` | `text`        | Supabase Storage path (nullable)   |
| `total_pages`  | `int`         | DEFAULT 0                          |
| `total_chunks` | `int`         | DEFAULT 0                          |
| `status`       | `text`        | DEFAULT `'ready'`                  |
| `created_at`   | `timestamptz` | DEFAULT `now()`                    |

### 2.3 `chunks`
The retrieval unit. `embedding` is a 768-dim pgvector for semantic search; `content` is truncated to ~256 tokens and `parent_content` is the larger parent block (~512 tokens) used as LLM context.

| Column           | Type           | Notes                                      |
|------------------|----------------|--------------------------------------------|
| `id`             | `uuid` (PK)    | DEFAULT `gen_random_uuid()`                |
| `document_id`    | `uuid` (FK)    | → `documents.id`, ON DELETE CASCADE        |
| `content`        | `text`         | Child chunk (embedded & searched)          |
| `parent_content` | `text`         | Parent chunk (LLM context)                 |
| `page_num`       | `int`          | 1-indexed page                             |
| `chunk_index`    | `int`          | Order within the document                  |
| `embedding`      | `vector(768)`  | gemini-embedding-001                       |
| `created_at`     | `timestamptz`  | DEFAULT `now()`                            |

**Indexes**: `idx_chunks_document_id` (document_id), GIN `to_tsvector('english', content)`.

### 2.4 `conversations`

| Column         | Type          | Notes                                     |
|----------------|---------------|-------------------------------------------|
| `id`           | `uuid` (PK)   | DEFAULT `gen_random_uuid()`               |
| `user_id`      | `uuid` (FK)   | → `profiles.id`, ON DELETE CASCADE        |
| `title`        | `text`        | e.g. `'Chat about research.pdf'`          |
| `document_ids` | `jsonb`       | Array of documents in scope, DEFAULT `[]` |
| `created_at`   | `timestamptz` | DEFAULT `now()`                           |

### 2.5 `messages`

| Column           | Type          | Notes                                          |
|------------------|---------------|------------------------------------------------|
| `id`             | `uuid` (PK)   | DEFAULT `gen_random_uuid()`                    |
| `conversation_id`| `uuid` (FK)   | → `conversations.id`, ON DELETE CASCADE        |
| `role`           | `text`        | CHECK IN (`'user'`, `'assistant'`)             |
| `content`        | `text`        | NOT NULL                                       |
| `sources`        | `jsonb`       | Source chunks for assistant messages (nullable)|
| `created_at`     | `timestamptz` | DEFAULT `now()`                                |

---

## 3. RPC Search Functions

### 3.1 `match_chunks_vector(query_embedding vector(768), doc_id_list uuid[], match_count int DEFAULT 10)`
Semantic search via cosine distance:

```sql
1 - (c.embedding <=> query_embedding) AS similarity
```

Returns: `id, document_id, content, parent_content, page_num, chunk_index, filename, similarity`, ordered by similarity DESC, limited to `match_count`.

### 3.2 `match_chunks_keyword(search_query text, doc_id_list uuid[], match_count int DEFAULT 10)`
Keyword search via PostgreSQL FTS:

```sql
WHERE to_tsvector('english', c.content) @@ plainto_tsquery('english', search_query)
ORDER BY ts_rank(to_tsvector('english', c.content), q) DESC
```

Returns the same column shape as the vector function so both feed the RRF merge identically.

---

## 4. Row-Level Security

| Table          | Policy                  | Rule                                    |
|----------------|-------------------------|-----------------------------------------|
| `profiles`     | `SELECT`/`UPDATE` own   | `auth.uid() = id`                       |
| `documents`    | `ALL` own               | `auth.uid() = user_id`                  |
| `chunks`       | `ALL` via document      | EXISTS document owned by `auth.uid()`   |
| `conversations`| `ALL` own               | `auth.uid() = user_id`                  |
| `messages`     | `ALL` via conversation  | EXISTS conversation owned by `auth.uid()`|

**Storage**: private bucket `documents`, per-user folder `{auth.uid()}/`, access policy scoped via `storage.foldername(name)`.

---

## 5. Conventions
- All tables use `timestamptz` timestamps with `DEFAULT now()`.
- IDs are `uuid` with `DEFAULT gen_random_uuid()` (pgcrypto).
- `schema.sql` is idempotent (IF NOT EXISTS / OR REPLACE) and re-runnable in the Supabase SQL Editor.

---

## 6. Usage Metering (TPM / RPM / RPD)

The composer displays live credit meters so users understand their rate limits:
- **TPM** (tokens/min): sum of prompt + completion tokens per rolling 60s window.
- **RPM** (requests/min): count of `/api/chat` requests per rolling 60s window.
- **RPD** (requests/day): count of `/api/chat` requests per calendar day.

Implementation:
- The backend already knows token counts (prompt + generated) per request.
- A rolling-window counter keyed by `user_id` keeps timestamped samples.
- **Single Render container (current deployment)**: an in-process dict is sufficient and zero-dependency.
- **Multi-instance**: persist samples to a `usage_log` table (or Redis) so meters aggregate across replicas.
- Exposed via `GET /api/usage` for the React composer to render progress bars.

These meters are display-only; hard enforcement of Gemini's actual quotas is delegated to Google's API (errors surface via SSE `error` events).