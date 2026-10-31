"""
Unit tests for the RAG pipeline (Phase 2).

Run with::

    python -m pytest rag/test_pipeline.py -v

Or directly::

    python rag/test_pipeline.py
"""

from __future__ import annotations

import unittest
from unittest.mock import patch

from rag.chunker import (
    chunk_document,
    estimate_chunk_count,
    _resolve_page,
)


# ===================================================================
# chunker.py
# ===================================================================

class TestChunker(unittest.TestCase):
    """Tests for the parent-child chunking module."""

    def test_chunk_document_basic(self) -> None:
        """Happy path: a short document produces at least one chunk."""
        text = "Hello world. " * 200
        result = chunk_document(text, {1: text})
        self.assertIsInstance(result, list)
        self.assertGreater(len(result), 0)
        # Every chunk must have the expected keys
        for key in ("content", "parent_content", "page_num", "chunk_index", "doc_id"):
            self.assertIn(key, result[0], f"Missing key: {key}")

    def test_chunk_document_empty(self) -> None:
        """Edge case: empty text raises ValueError."""
        with self.assertRaises(ValueError):
            chunk_document("   ", {})

    def test_chunk_document_single_word(self) -> None:
        """Edge case: bare minimum content."""
        text = "Hello."
        result = chunk_document(text, {1: text})
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["page_num"], 1)
        self.assertIsNone(result[0]["doc_id"])

    def test_chunk_document_page_mapping(self) -> None:
        """Chunks are assigned to the correct page via markers."""
        # Two distinct pages with enough content to span multiple chunks
        text = (
            "--- PAGE 1 ---\n"
            + "Content on page one. " * 200
            + "--- PAGE 2 ---\n"
            + "Content on page two. " * 200
        )
        result = chunk_document(text, {1: "page1", 2: "page2"})
        page_nums = {c["page_num"] for c in result}
        self.assertTrue(
            page_nums.issubset({1, 2}),
            f"Expected pages 1 or 2, got: {page_nums}",
        )
        self.assertGreater(len(result), 0)

    def test_estimate_chunk_count_non_empty(self) -> None:
        """estimate_chunk_count returns a positive integer."""
        count = estimate_chunk_count("A " * 500)
        self.assertIsInstance(count, int)
        self.assertGreater(count, 0)

    def test_estimate_chunk_count_zero(self) -> None:
        """estimate_chunk_count on near-empty text returns at least 1."""
        count = estimate_chunk_count("Hi.")
        self.assertGreaterEqual(count, 1)

    def test_resolve_page_found(self) -> None:
        """Chunk found after markers → correct page."""
        text = "--- PAGE 1 ---\nA\n--- PAGE 2 ---\nB\n" * 10
        page = _resolve_page("A", text, {1: "A", 2: "B"}, 0)
        self.assertIn(page, (1, 2))

    def test_resolve_page_fallback(self) -> None:
        """Chunk not found → default to page 1."""
        page = _resolve_page("ZZZ_NOT_FOUND", "Hello world", {}, 0)
        self.assertEqual(page, 1)

    def test_chunk_index_sequential(self) -> None:
        """Chunk indices are sequential from 0."""
        text = "Word. " * 500
        result = chunk_document(text, {1: text})
        indices = [c["chunk_index"] for c in result]
        self.assertEqual(indices, list(range(len(result))))


# ===================================================================
# embedder.py
# ===================================================================

class TestEmbedder(unittest.TestCase):
    """Tests for the GeminiEmbedder class."""

    def setUp(self) -> None:
        self.patcher = patch("rag.embedder.genai.Client")
        self.mock_client = self.patcher.start()
        self.addCleanup(self.patcher.stop)

    def test_embed_chunks_empty(self) -> None:
        """Empty input returns empty unchanged."""
        from rag.embedder import GeminiEmbedder
        e = GeminiEmbedder(api_key="test-key")
        result = e.embed_chunks([])
        self.assertEqual(result, [])

    def test_embed_chunks_missing_content(self) -> None:
        """Chunk without 'content' key raises ValueError."""
        from rag.embedder import GeminiEmbedder
        e = GeminiEmbedder(api_key="test-key")
        with self.assertRaises(ValueError):
            e.embed_chunks([{"nope": "nothing"}])

    def test_embed_batch_retry_decorator(self) -> None:
        """_embed_batch has the tenacity retry attribute."""
        from rag.embedder import GeminiEmbedder
        e = GeminiEmbedder(api_key="test-key")
        self.assertTrue(hasattr(e._embed_batch, "retry"),
                        "Expected tenacity.retry wrapper")

    def test_client_error_fails_fast_with_its_message(self) -> None:
        """A 4xx is not retried and is not wrapped in RetryError."""
        from google.genai import errors
        from rag.embedder import GeminiEmbedder
        e = GeminiEmbedder(api_key="test-key")
        err = errors.ClientError(400, {"error": {"message": "API key not valid"}})
        e._client.models.embed_content.side_effect = err

        with self.assertRaises(errors.ClientError) as caught:
            e._embed_batch(["text"])

        self.assertIn("API key not valid", str(caught.exception))
        self.assertEqual(e._client.models.embed_content.call_count, 1)

    def test_only_transient_errors_are_retryable(self) -> None:
        """429 and 5xx retry; other 4xx do not."""
        from google.genai import errors
        from rag.embedder import _is_transient
        self.assertTrue(_is_transient(errors.ClientError(429, {})))
        self.assertTrue(_is_transient(errors.ServerError(503, {})))
        self.assertFalse(_is_transient(errors.ClientError(403, {})))


# ===================================================================
# retriever.py
# ===================================================================

class TestRetriever(unittest.TestCase):
    """Tests for the HybridRetriever class."""

    def test_init_empty_doc_ids(self) -> None:
        """Constructor rejects empty doc_ids."""
        from rag.embedder import GeminiEmbedder
        from rag.retriever import HybridRetriever
        e = GeminiEmbedder(api_key="test")
        with self.assertRaises(ValueError):
            HybridRetriever(doc_ids=[], embedder=e)

    def test_rrf_merge_both_empty(self) -> None:
        """RRF merge of two empty lists returns empty list."""
        from rag.retriever import HybridRetriever
        result = HybridRetriever._rrf_merge([], [])
        self.assertEqual(result, [])

    def test_rrf_merge_vector_only(self) -> None:
        """RRF merge with only vector results works."""
        from rag.retriever import HybridRetriever
        vec = [{"id": "a", "content": "x"},
               {"id": "b", "content": "y"}]
        result = HybridRetriever._rrf_merge(vec, [])
        self.assertEqual(len(result), 2)
        self.assertEqual(result[0]["id"], "a")

    def test_rrf_merge_keyword_only(self) -> None:
        """RRF merge with only keyword results works."""
        from rag.retriever import HybridRetriever
        kw = [{"id": "c", "content": "z"}]
        result = HybridRetriever._rrf_merge([], kw)
        self.assertEqual(len(result), 1)

    def test_rrf_merge_hybrid_ordering(self) -> None:
        """Items appearing in both lists get a higher combined score."""
        from rag.retriever import HybridRetriever
        vec = [{"id": "a", "content": "x"}, {"id": "b", "content": "y"}]
        kw = [{"id": "b", "content": "y"},  # overlap
              {"id": "c", "content": "z"}]
        result = HybridRetriever._rrf_merge(vec, kw)
        ids = [r["id"] for r in result]
        # 'b' appears in both → should rank first
        self.assertEqual(ids[0], "b",
                         f"Expected 'b' first, got {ids}")


# ===================================================================
# generator.py
# ===================================================================

class TestGenerator(unittest.TestCase):
    """Tests for the GeminiGenerator class."""

    def setUp(self) -> None:
        self.patcher = patch("rag.generator.genai.Client")
        self.mock_client = self.patcher.start()
        self.addCleanup(self.patcher.stop)

    def test_build_prompt_contains_query(self) -> None:
        """Prompt text includes the user query."""
        from rag.generator import GeminiGenerator
        g = GeminiGenerator(api_key="test")
        prompt = g._build_prompt("What is the answer?", [], [])
        self.assertIn("What is the answer?", prompt)
        self.assertIn("ANSWER", prompt)
        self.assertIn("QUESTION", prompt)
        self.assertIn("CONTEXT", prompt)

    def test_build_prompt_with_context(self) -> None:
        """Prompt includes context, history, and query."""
        from rag.generator import GeminiGenerator
        g = GeminiGenerator(api_key="test")
        prompt = g._build_prompt(
            query="What is X?",
            chunks=[{
                "filename": "doc.pdf",
                "page_num": 3,
                "hybrid_score": 0.85,
                "parent_content": "X is something important.",
            }],
            history=[{"role": "user", "content": "Hello"},
                     {"role": "assistant", "content": "Hi! Ask me anything."}],
        )
        self.assertIn("What is X?", prompt)
        self.assertIn("doc.pdf", prompt)
        self.assertIn("Page 3", prompt)
        self.assertIn("X is something important.", prompt)
        self.assertIn("Hello", prompt)
        self.assertIn("Hi!", prompt)
        self.assertIn("[1]", prompt)
        self.assertIn("You are a helpful research assistant", prompt)

    def test_build_prompt_no_chunks(self) -> None:
        """Prompt handles empty chunk list gracefully."""
        from rag.generator import GeminiGenerator
        g = GeminiGenerator(api_key="test")
        prompt = g._build_prompt("Q?", [], [])
        self.assertIn("No relevant context", prompt)

    def test_build_prompt_no_history(self) -> None:
        """Prompt handles empty history gracefully."""
        from rag.generator import GeminiGenerator
        g = GeminiGenerator(api_key="test")
        prompt = g._build_prompt("Q?", [{"content": "blah"}], [])
        self.assertIn("No previous conversation", prompt)


# ===================================================================
# Run
# ===================================================================

if __name__ == "__main__":
    unittest.main(verbosity=2)
