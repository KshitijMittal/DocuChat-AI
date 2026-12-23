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
import re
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

        filename_by_id: Dict[str, str] = {}
        vector_doc_ids: List[str] = []
        try:
            doc_rows = (
                self._supabase.table("documents")
                .select("id,filename,status")
                .in_("id", self._doc_ids)
                .execute()
                .data
                or []
            )
            filename_by_id = {
                str(row["id"]): str(row.get("filename") or "")
                for row in doc_rows
            }
            keyword_only = {
                str(row["id"])
                for row in doc_rows
                if row.get("status") != "ready"
            }
            vector_doc_ids = [
                doc_id for doc_id in self._doc_ids
                if doc_id not in keyword_only
            ]
        except Exception:
            vector_doc_ids = self._doc_ids

        query_vector = None
        if vector_doc_ids:
            try:
                query_vector = self._embedder.embed_query(query)
            except Exception as exc:
                # Keyword search still works when the embedding quota is spent.
                logger.warning(
                    "Query embedding failed [%s]; using keyword search only: %s",
                    type(exc).__name__,
                    exc,
                )

        vec_results: List[Dict] = []
        if query_vector is not None and vector_doc_ids:
            vec_response = self._supabase.rpc(
                "match_chunks_vector",
                {
                    "query_embedding": query_vector,
                    "doc_id_list": vector_doc_ids,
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
        if not kw_results and not vec_results:
            kw_results = self._local_keyword_search(query, k, filename_by_id)

        fused = self._rrf_merge(vec_results, kw_results)[:k]
        return self._enrich_with_parents(fused)

    _STOPWORDS = frozenset(
        "a an the and or but if then than of to in on at for from by with as "
        "is are was were be been being do does did has have had can could "
        "should would will shall may might must this that these those it its "
        "they them their there here what which who whom whose when where why "
        "how i you your we our us he she his her him not no so such about "
        "into over under".split()
    )

    def _local_keyword_search(
        self, query: str, k: int, filenames: Dict[str, str]
    ) -> List[Dict]:
        """OR-rank chunks locally when full-text AND search finds nothing."""
        terms = {
            t for t in re.findall(r"[a-z0-9]+", query.lower())
            if len(t) > 1 and t not in self._STOPWORDS
        }
        if not terms:
            return []
        try:
            rows = (
                self._supabase.table("chunks")
                .select(
                    "id,document_id,content,parent_content,page_num,chunk_index"
                )
                .in_("document_id", self._doc_ids)
                .execute()
                .data
                or []
            )
        except Exception:
            logger.exception("Local keyword fallback failed")
            return []
        scored = []
        for row in cast(List[Dict], rows):
            text = f"{row.get('content') or ''} {row.get('parent_content') or ''}"
            words = set(re.findall(r"[a-z0-9]+", text.lower()))
            matched = terms & words
            if matched:
                scored.append((len(matched), row))
        scored.sort(key=lambda item: (-item[0], item[1].get("chunk_index", 0)))
        return [
            {
                **row,
                "filename": filenames.get(str(row.get("document_id")), ""),
                "similarity": score / len(terms),
            }
            for score, row in scored[:k]
        ]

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
