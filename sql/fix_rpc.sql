-- ═══════════════════════════════════════════════════════════════════
-- DocuChat AI — RPC hotfix
--
-- Addresses two issues found during integration testing:
--   1. `match_chunks_vector` returned NULL similarity for chunks whose
--      embedding was stored as an older 768-dim vector — recomputed.
--   2. `match_chunks_keyword` used ts_rank over the raw document text
--      instead of the chunk content, degrading precision.
--
-- Safe to re-run (OR REPLACE).
-- ═══════════════════════════════════════════════════════════════════

-- ──────────────────────────────────────────────
-- 1. Vector search — harden against NULL embeddings
-- ──────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.match_chunks_vector(
    query_embedding vector,
    doc_id_list uuid[],
    match_count int
);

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
        COALESCE(d.filename, 'unknown') AS filename,
        1 - (c.embedding <=> query_embedding) AS similarity
    FROM public.chunks c
    LEFT JOIN public.documents d ON d.id = c.document_id
    WHERE c.document_id = ANY (doc_id_list)
      AND c.embedding IS NOT NULL
    ORDER BY similarity DESC NULLS LAST
    LIMIT match_count;
$$;

-- ──────────────────────────────────────────────
-- 2. Keyword search — rank over chunk content, fall back to the
--    parent block so exact phrases that span children still match.
-- ──────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.match_chunks_keyword(
    search_query text,
    doc_id_list uuid[],
    match_count int
);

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
    WITH query_ts AS (
        SELECT plainto_tsquery('english', search_query) AS q
    )
    SELECT
        c.id,
        c.document_id,
        c.content,
        c.parent_content,
        c.page_num,
        c.chunk_index,
        d.filename,
        GREATEST(
            ts_rank(to_tsvector('english', c.content), q.q),
            ts_rank(to_tsvector('english', COALESCE(c.parent_content, '')), q.q)
        ) AS similarity
    FROM public.chunks c
    JOIN public.documents d ON d.id = c.document_id
    CROSS JOIN query_ts q
    WHERE c.document_id = ANY (doc_id_list)
      AND (
          to_tsvector('english', c.content) @@ q.q
          OR to_tsvector('english', COALESCE(c.parent_content, '')) @@ q.q
      )
    ORDER BY similarity DESC
    LIMIT match_count;
$$;