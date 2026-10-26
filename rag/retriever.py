"""
Hybrid search: pgvector cosine similarity + PostgreSQL full-text search,
merged via Reciprocal Rank Fusion (RRF).

Why hybrid?
    - Vector search excels at semantic similarity but misses exact phrases,
      section numbers, or technical jargon.
    - Keyword search catches exact terms but misses synonyms and conceptual
      matches.
    - RRF combines both rank-lists into a single, more robust result set.

Pipeline
--------
1. Embed the query → 768‑dim vector (via ``GeminiEmbedder``).
2. pgvector cosine-similarity search → top-10.
3. PostgreSQL ``tsvector`` full-text search → top-10.
4. RRF merge → top-*k* results (default 5).
5. Enrich each result with its parent content for LLM context.
"""

from __future__ import annotations

import logging
from typing import Dict, List, cast

from db.database import get_user_supabase
from rag.embedder import GeminiEmbedder

logger = logging.getLogger(__name__)

# ──────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────

RRF_CONSTANT = 60   # standard RRF k constant
VECTOR_TOP_K = 10   # candidates from vector search
KEYWORD_TOP_K = 10  # candidates from keyword search
FINAL_TOP_K = 5     # final results after RRF fusion


# ──────────────────────────────────────────────
# Retriever class
# ──────────────────────────────────────────────

class HybridRetriever:
    """
    Retrieves relevant document chunks via hybrid vector + keyword search.

    Parameters
    ----------
    doc_ids : list[str]
        UUIDs of the documents to restrict the search to.
    embedder : GeminiEmbedder
        Shared embedder instance (avoids re-creating the API client).
    """

    def __init__(self, doc_ids: List[str], embedder: GeminiEmbedder) -> None:
        if not doc_ids:
            raise ValueError("At least one document ID is required.")
        self._doc_ids = doc_ids
        self._embedder = embedder
        self._supabase = get_user_supabase()

    def hybrid_search(self, query: str, k: int = FINAL_TOP_K) -> List[Dict]:
        """
        Perform hybrid vector + keyword search and return the top-*k* chunks
        enriched with parent content.

        Parameters
        ----------
        query : str
            The user's question.  Must be non-empty.
        k : int
            Number of final results to return (default 5).

        Returns
        -------
        list[dict]
            Each result dict contains the chunk data plus::

                {
                    …original chunk columns…,
                    "parent_content": str,   # parent-chunk text for LLM context
                    "hybrid_score":   float, # RRF combined score
                }

        Raises
        ------
        ValueError
            If *query* is empty.
        """
        query = query.strip()
        if not query:
            raise ValueError("Search query must be a non-empty string.")

        query_vector = self._embedder._embed_batch([query])[0]

        vec_response = self._supabase.rpc(
            "match_chunks_vector",
            {
                "query_embedding": query_vector,
                "doc_id_list": self._doc_ids,
                "match_count": VECTOR_TOP_K,
            },
        ).execute()
        vec_results = cast(List[Dict], vec_response.data or [])

        kw_response = self._supabase.rpc(
            "match_chunks_keyword",
            {
                "search_query": query,
                "doc_id_list": self._doc_ids,
                "match_count": KEYWORD_TOP_K,
            },
        ).execute()
        kw_results = cast(List[Dict], kw_response.data or [])

        fused = self._rrf_merge(vec_results, kw_results)[:k]
        return self._enrich_with_parents(fused)

    @staticmethod
    def _rrf_merge(
        vector_results: List[Dict],
        keyword_results: List[Dict],
    ) -> List[Dict]:
        """
        Merge two rank-ordered result lists using Reciprocal Rank Fusion.

        Each result dict is expected to have an ``"id"`` key that uniquely
        identifies the chunk.  The combined RRF score is injected back into
        each result dict as ``"rrf_score"`` so that callers (and downstream
        enrichment) can use the true fusion score.
        """
        combined: Dict[str, Dict] = {}
        for rank, r in enumerate(vector_results):
            chunk_id = r["id"]
            combined[chunk_id] = {
                "rrf_score": 1.0 / (RRF_CONSTANT + rank),
                "data": r,
                "source": "vector",
            }
        for rank, r in enumerate(keyword_results):
            chunk_id = r["id"]
            if chunk_id in combined:
                combined[chunk_id]["rrf_score"] += 1.0 / (RRF_CONSTANT + rank)
                combined[chunk_id]["source"] = "hybrid"
            else:
                combined[chunk_id] = {
                    "rrf_score": 1.0 / (RRF_CONSTANT + rank),
                    "data": r,
                    "source": "keyword",
                }

        sorted_items = sorted(
            combined.values(),
            key=lambda x: x["rrf_score"],
            reverse=True,
        )
        for item in sorted_items:
            item["data"]["rrf_score"] = item["rrf_score"]
        return [item["data"] for item in sorted_items]

    def _enrich_with_parents(self, chunks: List[Dict]) -> List[Dict]:
        """
        Bulk-fetch ``parent_content`` for all chunks and attach it together
        with the RRF score.

        Uses a single ``IN`` query instead of N individual lookups.
        When a chunk has no parent content (e.g. a standalone single-chunk
        document), the chunk's own content is used as a fallback.
        """
        if not chunks:
            return []
        chunk_ids = [c["id"] for c in chunks]
        try:
            parent_resp = (
                self._supabase.table("chunks")
                .select("id, parent_content, content")
                .in_("id", chunk_ids)
                .execute()
            )
            parent_map = {}
            for row in cast(List[Dict], parent_resp.data or []):
                parent_map[row["id"]] = (
                    row.get("parent_content") or row.get("content", "")
                )
        except Exception:
            logger.exception(
                "Bulk fetch of parent_content failed for %d chunk(s)",
                len(chunk_ids),
            )
            parent_map = {}

        enriched = []
        for item in chunks:
            chunk_id = item["id"]
            item["parent_content"] = parent_map.get(chunk_id, item.get("content", ""))
            item["hybrid_score"] = item.get(
                "rrf_score", item.get("similarity", 0.0)
            )
            enriched.append(item)

        enriched.sort(key=lambda x: x.get("hybrid_score", 0), reverse=True)
        return enriched
