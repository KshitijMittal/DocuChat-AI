"""Regression tests for the step-3 fixes: source persistence, storage-path
recording, and document scoping for unscoped conversations."""

from __future__ import annotations

import unittest
from typing import Any
from unittest.mock import ANY, MagicMock, patch

from api.services import rag
from db import crud


class _Query:
    """Minimal stand-in for a Supabase query builder."""

    def __init__(self, sink: list[dict]) -> None:
        self._sink = sink

    def insert(self, payload: dict) -> "_Query":
        self._sink.append(payload)
        return self

    def execute(self) -> Any:
        return type("Result", (), {"data": [{"id": "row-1"}]})()


def _client(sink: list[dict]) -> MagicMock:
    client = MagicMock()
    client.table.return_value = _Query(sink)
    return client


class TestPersistence(unittest.TestCase):
    def test_save_message_stores_sources_as_json_array(self) -> None:
        sink: list[dict] = []
        with patch("db.crud.get_user_supabase", return_value=_client(sink)):
            crud.save_message("c1", "assistant", "hi", sources=[{"index": 1}])
        # A JSON string here would be stored as a jsonb scalar, not an array.
        self.assertIsInstance(sink[0]["sources"], list)

    def test_create_document_records_storage_path(self) -> None:
        sink: list[dict] = []
        with patch("db.crud.get_user_supabase", return_value=_client(sink)):
            crud.create_document("u1", "a.pdf", 3, 10, "u1/a.pdf")
        self.assertEqual(sink[0]["storage_path"], "u1/a.pdf")


class TestDeleteDocumentPrunesConversations(unittest.TestCase):
    def test_removes_the_deleted_id_from_conversations(self) -> None:
        client = MagicMock()
        chain = client.table.return_value.select.return_value.contains.return_value
        chain.execute.return_value.data = [
            {"id": "c1", "document_ids": ["d1", "d2"]},
        ]

        with patch("db.crud.get_user_supabase", return_value=client):
            crud.delete_document("d1")

        client.table.return_value.update.assert_called_once_with(
            {"document_ids": ["d2"]}
        )
        client.table.assert_any_call("documents")


class TestStreamChatScope(unittest.IsolatedAsyncioTestCase):
    async def test_unscoped_conversation_never_searches_all_documents(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}

        with (
            patch.object(rag, "_install"),
            patch.object(
                rag.crud, "get_conversation",
                return_value={"id": "c1", "document_ids": []},
            ),
            patch.object(rag.crud, "get_documents") as get_documents,
            patch.object(rag.crud, "save_message"),
            patch.object(rag, "GeminiEmbedder") as embedder_cls,
            patch.object(rag, "HybridRetriever") as ret_cls,
        ):
            events = [
                event
                async for event in rag.stream_chat(
                    user, "c1", "q", "Formal", "Strict"
                )
            ]

        get_documents.assert_not_called()
        embedder_cls.assert_not_called()
        ret_cls.assert_not_called()
        self.assertEqual(events[-1]["type"], "error")
        self.assertIn("no document", events[-1]["message"].lower())

    async def test_search_only_uses_the_conversation_document_ids(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}

        async def fake_stream(*_args: Any, **_kwargs: Any):
            yield "hi"

        with (
            patch.object(rag, "_install"),
            patch.object(
                rag.crud, "get_conversation",
                return_value={"id": "c1", "document_ids": ["d1"]},
            ),
            patch.object(rag.crud, "get_history", return_value=[]),
            patch.object(rag.crud, "save_message"),
            patch.object(rag, "resolve_api_key", return_value="k"),
            patch.object(rag, "GeminiEmbedder"),
            patch.object(rag, "GeminiGenerator") as gen_cls,
            patch.object(rag, "HybridRetriever") as ret_cls,
            patch.object(rag, "usage"),
        ):
            gen_cls.return_value.stream = fake_stream
            ret_cls.return_value.hybrid_search.return_value = []
            events = [
                event
                async for event in rag.stream_chat(
                    user, "c1", "q", "Formal", "Strict"
                )
            ]

        ret_cls.assert_called_once_with(doc_ids=["d1"], embedder=ANY)
        self.assertEqual(events[-1], {"type": "done"})


class TestEmptyExtraction(unittest.IsolatedAsyncioTestCase):
    """A scanned/handwritten PDF must fail fast, not become a useless document."""

    def test_has_text_ignores_page_markers(self) -> None:
        self.assertFalse(rag._has_text("\n--- PAGE 1 ---\n\n--- PAGE 2 ---\n"))
        self.assertTrue(rag._has_text("\n--- PAGE 1 ---\nHello, this is text."))

    async def test_ingest_rejects_marker_only_text_before_embedding(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}
        markers = "".join(f"\n--- PAGE {i} ---\n" for i in range(1, 4))

        with (
            patch.object(rag, "_install"),
            patch.object(rag, "_extract", return_value=(3, markers)),
            patch.object(rag, "GeminiEmbedder") as embedder_cls,
        ):
            events = [
                event async for event in rag.ingest_stream(user, "scan.pdf", b"%PDF")
            ]

        embedder_cls.assert_not_called()
        self.assertEqual(events[-1]["type"], "error")
        self.assertIn("OCR", events[-1]["message"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
