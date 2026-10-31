-- ═══════════════════════════════════════════════════════════════════
-- DocuChat AI — Supabase schema (idempotent)
--
-- Run this in the Supabase SQL Editor on a fresh project.
-- Safe to re-run: every object is created with IF NOT EXISTS /
-- OR REPLACE so it can be applied repeatedly without errors.
-- ═══════════════════════════════════════════════════════════════════

-- ──────────────────────────────────────────────
-- Extensions
-- ──────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ──────────────────────────────────────────────
-- 1. profiles — one row per auth user (BYOK key lives here)
-- ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.profiles (
    id               uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
    email            text NOT NULL,
    name             text,               -- display name the app greets the user by
    custom_gemini_key text,              -- BYOK: user-supplied Gemini key
    created_at       timestamptz NOT NULL DEFAULT now()
);

-- Bring forward older installations that lack the name column.
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS name text;

-- ──────────────────────────────────────────────
-- 2. documents
-- ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.documents (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
    filename     text NOT NULL,
    storage_path text,                    -- Supabase Storage path (nullable)
    total_pages  int NOT NULL DEFAULT 0,
    total_chunks int NOT NULL DEFAULT 0,
    status       text NOT NULL DEFAULT 'ready',
    created_at   timestamptz NOT NULL DEFAULT now()
);

-- Bring forward older installations created before tenant ownership was added.
-- Existing rows must be backfilled before this column can be made NOT NULL.
ALTER TABLE public.documents
    ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES public.profiles (id) ON DELETE CASCADE;

-- Same for columns added after the first release (CREATE TABLE IF NOT EXISTS
-- above does nothing when the table already exists).
ALTER TABLE public.documents
    ADD COLUMN IF NOT EXISTS storage_path text;
ALTER TABLE public.documents
    ADD COLUMN IF NOT EXISTS total_pages int NOT NULL DEFAULT 0;
ALTER TABLE public.documents
    ADD COLUMN IF NOT EXISTS total_chunks int NOT NULL DEFAULT 0;
ALTER TABLE public.documents
    ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'ready';

CREATE INDEX IF NOT EXISTS idx_documents_user_id
    ON public.documents (user_id);

-- ──────────────────────────────────────────────
-- 3. chunks — parent-child pairs + pgvector embedding
-- ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.chunks (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id    uuid NOT NULL REFERENCES public.documents (id) ON DELETE CASCADE,
    content        text NOT NULL,        -- child chunk (embedded & searched)
    parent_content text,                 -- parent chunk (context for LLM)
    page_num       int NOT NULL DEFAULT 1,
    chunk_index    int NOT NULL DEFAULT 0,
    embedding      vector(768),          -- gemini-embedding-001, 768 dims
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chunks_document_id
    ON public.chunks (document_id);

CREATE INDEX IF NOT EXISTS idx_chunks_parent_keywords
    ON public.chunks
    USING gin (to_tsvector('english', content));

-- ──────────────────────────────────────────────
-- 4. conversations
-- ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.conversations (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
    title        text NOT NULL,
    document_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at   timestamptz NOT NULL DEFAULT now()
);

-- Compatibility for installations created before conversations were tenant-scoped.
ALTER TABLE public.conversations
    ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES public.profiles (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_conversations_user_id
    ON public.conversations (user_id);

-- ──────────────────────────────────────────────
-- 5. messages
-- ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.messages (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL REFERENCES public.conversations (id) ON DELETE CASCADE,
    role            text NOT NULL CHECK (role IN ('user', 'assistant')),
    content         text NOT NULL,
    sources         jsonb,               -- source chunks on assistant messages
    created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.messages
    ADD COLUMN IF NOT EXISTS sources jsonb;

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id
    ON public.messages (conversation_id, created_at DESC);

-- ──────────────────────────────────────────────
-- 6. RPC: vector search (pgvector cosine similarity)
-- ──────────────────────────────────────────────

-- Search is exact on purpose. An ANN index (ivfflat/hnsw) returns approximate
-- neighbours unless probes/ef_search are tuned, which silently degrades
-- retrieval. Only add one above ~100k chunks, and tune it if you do.
DROP FUNCTION IF EXISTS public.match_chunks_vector(vector, uuid[], int);

CREATE OR REPLACE FUNCTION public.match_chunks_vector(
    query_embedding vector(768),
    doc_id_list     uuid[],
    match_count     int DEFAULT 10
)
RETURNS TABLE (
    id             uuid,
    document_id    uuid,
    content        text,
    parent_content text,
    page_num       int,
    chunk_index    int,
    filename       text,
    similarity     float
)
LANGUAGE sql STABLE PARALLEL SAFE
AS $$
    SELECT
        c.id,
        c.document_id,
        c.content,
        c.parent_content,
        c.page_num,
        c.chunk_index,
        d.filename,
        1 - (c.embedding <=> query_embedding) AS similarity
    FROM public.chunks c
    JOIN public.documents d ON d.id = c.document_id
    WHERE c.document_id = ANY (doc_id_list)
      AND c.embedding IS NOT NULL
    ORDER BY c.embedding <=> query_embedding
    LIMIT match_count;
$$;

-- ──────────────────────────────────────────────
-- 7. RPC: keyword search (PostgreSQL full-text)
-- ──────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.match_chunks_keyword(text, uuid[], int);

CREATE OR REPLACE FUNCTION public.match_chunks_keyword(
    search_query text,
    doc_id_list  uuid[],
    match_count  int DEFAULT 10
)
RETURNS TABLE (
    id             uuid,
    document_id    uuid,
    content        text,
    parent_content text,
    page_num       int,
    chunk_index    int,
    filename       text,
    similarity     float
)
LANGUAGE sql STABLE PARALLEL SAFE
AS $$
    SELECT
        c.id,
        c.document_id,
        c.content,
        c.parent_content,
        c.page_num,
        c.chunk_index,
        d.filename,
        ts_rank(
            to_tsvector('english', c.content),
            plainto_tsquery('english', search_query)
        ) AS similarity
    FROM public.chunks c
    JOIN public.documents d ON d.id = c.document_id
    WHERE c.document_id = ANY (doc_id_list)
      AND to_tsvector('english', c.content) @@ plainto_tsquery('english', search_query)
    ORDER BY similarity DESC
    LIMIT match_count;
$$;

-- ──────────────────────────────────────────────
-- 8. Row-Level Security (multi-tenancy)
-- ──────────────────────────────────────────────

ALTER TABLE public.profiles      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chunks        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages      ENABLE ROW LEVEL SECURITY;

-- profiles: users manage their own row
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
    FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
    FOR UPDATE USING (auth.uid() = id);

-- documents
DROP POLICY IF EXISTS "documents_all_own" ON public.documents;
CREATE POLICY "documents_all_own" ON public.documents
    FOR ALL USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- chunks (scoped via the parent document)
DROP POLICY IF EXISTS "chunks_all_own" ON public.chunks;
CREATE POLICY "chunks_all_own" ON public.chunks
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.documents d
            WHERE d.id = chunks.document_id AND d.user_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.documents d
            WHERE d.id = chunks.document_id AND d.user_id = auth.uid()
        )
    );

-- conversations
DROP POLICY IF EXISTS "conversations_all_own" ON public.conversations;
CREATE POLICY "conversations_all_own" ON public.conversations
    FOR ALL USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- messages (scoped via the parent conversation)
DROP POLICY IF EXISTS "messages_all_own" ON public.messages;
CREATE POLICY "messages_all_own" ON public.messages
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.conversations c
            WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.conversations c
            WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()
        )
    );

-- ──────────────────────────────────────────────
-- 9. Storage bucket for PDFs
-- ──────────────────────────────────────────────

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO NOTHING;

-- Signed/download access restricted to the owning user
DROP POLICY IF EXISTS "documents_storage_all_own" ON storage.objects;
CREATE POLICY "documents_storage_all_own" ON storage.objects
    FOR ALL USING (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1])
    WITH CHECK (bucket_id = 'documents' AND auth.uid()::text = (storage.foldername(name))[1]);