"""Regression tests for per-chat documents, editable turns, reliability
(timeouts/error persistence) and auth outage classification."""

from __future__ import annotations

import asyncio
import unittest
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

from google.genai import errors as genai_errors
from httpx import ConnectError
from supabase_auth import errors as auth_errors

from api import security
from api.routers import auth
from api.services import rag
from db import crud
from rag import generator


def _recording_save(saved: list[tuple]):
    """Mock save_message that records calls and returns a new message id."""

    def save(*args: Any, **kwargs: Any) -> dict:
        saved.append((args, kwargs))
        return {"id": "x"}

    return save


def _fake_client(data: list[dict]) -> MagicMock:
    client = MagicMock()
    query = client.table.return_value
    for attr in ("select", "eq", "order", "limit", "delete", "update", "insert"):
        getattr(query, attr).return_value = query
    query.execute.return_value = MagicMock(data=data)
    return client


class TestTitlesAndBinding(unittest.TestCase):
    def test_list_conversations_strips_legacy_prefix(self) -> None:
        client = _fake_client([{"id": "c1", "title": "Chat about report.pdf"}])
        with patch("db.crud.get_user_supabase", return_value=client):
            rows = crud.get_conversations("u1")
        self.assertEqual(rows[0]["title"], "report.pdf")

    def test_attach_document_appends_without_duplicates(self) -> None:
        client = _fake_client([{"document_ids": ["d1"]}])
        with patch("db.crud.get_user_supabase", return_value=client):
            crud.attach_document("c1", "d2")
        client.table.return_value.update.assert_called_once_with(
            {"document_ids": ["d1", "d2"]}
        )

        client2 = _fake_client([{"document_ids": ["d1", "d2"]}])
        with patch("db.crud.get_user_supabase", return_value=client2):
            crud.attach_document("c1", "d1")
        client2.table.return_value.update.assert_not_called()


class TestMessagePersistence(unittest.TestCase):
    def test_error_turn_round_trips_through_sources_envelope(self) -> None:
        sink: list[dict] = []
        client = MagicMock()

        class _Q:
            def insert(self, payload: dict) -> "_Q":
                sink.append(payload)
                return self

            def execute(self) -> Any:
                return MagicMock(data=[{"id": "m1"}])

        client.table.return_value = _Q()
        with patch("db.crud.get_user_supabase", return_value=client):
            crud.save_message(
                "c1", "assistant", "", error="boom", status="error",
                message_id="m1",
            )
        self.assertEqual(sink[0]["id"], "m1")
        self.assertEqual(
            sink[0]["sources"], {"_turn": {"status": "error", "error": "boom"}}
        )

        decoded = crud._decode_message(
            {
                "id": "m1",
                "role": "assistant",
                "content": "",
                "sources": sink[0]["sources"],
            }
        )
        self.assertEqual(decoded["error"], "boom")
        self.assertEqual(decoded["status"], "error")
        self.assertIsNone(decoded["sources"])

    def test_delete_messages_from_removes_tail(self) -> None:
        client = _fake_client(
            [{"id": "m1"}, {"id": "m2"}, {"id": "m3"}]
        )
        with patch("db.crud.get_user_supabase", return_value=client):
            ok = crud.delete_messages_from("c1", "m2")
        self.assertTrue(ok)
        client.table.return_value.delete.assert_called_once()
        client.table.return_value.in_.assert_called_once_with(
            "id", ["m2", "m3"]
        )


class TestSourceSerialization(unittest.TestCase):
    def test_source_includes_document_id(self) -> None:
        source = rag._serialize_source(
            {
                "document_id": "d1",
                "filename": "a.pdf",
                "page_num": 2,
                "hybrid_score": 0.5,
                "content": "text",
            },
            1,
        )
        self.assertEqual(source["document_id"], "d1")
        self.assertEqual(source["page_num"], 2)
        self.assertEqual(source["index"], 1)


class TestIngestBinding(unittest.IsolatedAsyncioTestCase):
    async def test_upload_to_existing_chat_attaches_not_creates(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}
        with (
            patch.object(rag, "_install"),
            patch.object(rag, "_extract", return_value=(1, "Some real text " * 5)),
            patch.object(rag, "chunk_document", return_value=[{"content": "c"}]),
            patch.object(rag, "resolve_api_key", return_value="k"),
            patch.object(rag, "GeminiEmbedder") as embedder_cls,
            patch.object(rag.crud, "get_conversation", return_value={"id": "c1"}),
            patch.object(rag.crud, "create_document", return_value={"id": "d9"}),
            patch.object(rag.crud, "store_chunks"),
            patch.object(rag.crud, "attach_document") as attach,
            patch.object(rag.crud, "create_conversation") as create_conv,
            patch.object(rag, "HybridRetriever"),
            patch.object(rag.database, "get_user_supabase", return_value=MagicMock()),
        ):
            embedder_cls.return_value.embed_chunks.return_value = [
                {"content": "c", "embedding": [0.1]}
            ]
            events = [
                e async for e in rag.ingest_stream(
                    user, "report.pdf", b"%PDF", conversation_id="c1"
                )
            ]

        create_conv.assert_not_called()
        attach.assert_called_once_with("c1", "d9")
        done = events[-1]
        self.assertEqual(done["type"], "done")
        self.assertEqual(done["conversation_id"], "c1")

    async def test_new_upload_title_has_no_chat_about_prefix(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}
        with (
            patch.object(rag, "_install"),
            patch.object(rag, "_extract", return_value=(1, "Some real text " * 5)),
            patch.object(rag, "chunk_document", return_value=[{"content": "c"}]),
            patch.object(rag, "resolve_api_key", return_value="k"),
            patch.object(rag, "GeminiEmbedder") as embedder_cls,
            patch.object(rag.crud, "create_document", return_value={"id": "d9"}),
            patch.object(rag.crud, "store_chunks"),
            patch.object(rag.crud, "create_conversation", return_value={"id": "c9"}) as create_conv,
            patch.object(rag, "HybridRetriever"),
            patch.object(rag.database, "get_user_supabase", return_value=MagicMock()),
        ):
            embedder_cls.return_value.embed_chunks.return_value = [
                {"content": "c", "embedding": [0.1]}
            ]
            _ = [e async for e in rag.ingest_stream(user, "report.pdf", b"%PDF")]

        create_conv.assert_called_once_with("u1", "report.pdf", ["d9"])

    async def test_embedding_quota_stores_keyword_only_chunks(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}
        daily_429 = genai_errors.ClientError(
            429,
            {"error": {"details": [{"violations": [
                {"quotaId": "EmbedContentRequestsPerDay-FreeTier"}
            ]}]}},
        )
        with (
            patch.object(rag, "_install"),
            patch.object(rag, "_extract", return_value=(1, "Some real text " * 5)),
            patch.object(rag, "chunk_document", return_value=[{"content": "c"}]),
            patch.object(rag, "resolve_api_key", return_value="k"),
            patch.object(rag, "GeminiEmbedder") as embedder_cls,
            patch.object(rag, "_document_intro", new=AsyncMock(return_value=("desc", []))),
            patch.object(rag.crud, "create_document", return_value={"id": "d9"}),
            patch.object(rag.crud, "store_chunks") as store_chunks,
            patch.object(rag.crud, "create_conversation", return_value={"id": "c9"}),
            patch.object(rag, "HybridRetriever"),
            patch.object(rag.database, "get_user_supabase", return_value=MagicMock()),
        ):
            embedder_cls.return_value.embed_chunks.side_effect = daily_429
            events = [
                e async for e in rag.ingest_stream(user, "report.pdf", b"%PDF")
            ]

        self.assertEqual(events[-1]["type"], "done")
        stored = store_chunks.call_args.args[0]
        self.assertEqual(stored, [{"content": "c"}])


class TestChatReliability(unittest.IsolatedAsyncioTestCase):
    async def test_edit_truncates_from_user_message_and_streams(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}

        async def fake_stream(*_args: Any, **_kwargs: Any):
            yield "new"

        saved: list[tuple] = []

        with (
            patch.object(rag, "_install"),
            patch.object(
                rag.crud, "get_conversation",
                return_value={"id": "c1", "document_ids": ["d1"]},
            ),
            patch.object(
                rag.crud, "get_message",
                return_value={"id": "m1", "role": "user", "content": "old"},
            ),
            patch.object(rag.crud, "delete_messages_from", return_value=True) as delete,
            patch.object(
                rag.crud, "save_message",
                side_effect=_recording_save(saved),
            ),
            patch.object(rag.crud, "get_history", return_value=[]),
            patch.object(rag, "resolve_api_key", return_value="k"),
            patch.object(rag, "GeminiEmbedder"),
            patch.object(rag, "GeminiGenerator") as gen_cls,
            patch.object(rag, "HybridRetriever") as ret_cls,
            patch.object(rag, "usage"),
        ):
            gen_cls.return_value.stream = fake_stream
            ret_cls.return_value.hybrid_search.return_value = []
            events = [
                e async for e in rag.stream_chat(
                    user, "c1", "edited", "Formal", "Strict",
                    edit_message_id="m1", message_id="m2",
                    assistant_message_id="m3",
                )
            ]

        delete.assert_called_once_with("c1", "m1")
        self.assertEqual(events[-1], {"type": "done"})
        # user message saved immediately with client id, assistant saved with id
        self.assertEqual(saved[0][0][:3], ("c1", "user", "edited"))
        self.assertEqual(saved[0][1]["message_id"], "m2")
        self.assertEqual(saved[1][0][:3], ("c1", "assistant", "new"))
        self.assertEqual(saved[1][1]["message_id"], "m3")

    async def test_stop_mid_stream_persists_stopped_turn(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}

        async def slow_stream(*_args: Any, **_kwargs: Any):
            yield "partial "
            await asyncio.sleep(3600)
            yield "rest"

        saved: list[tuple] = []
        with (
            patch.object(rag, "_install"),
            patch.object(
                rag.crud, "get_conversation",
                return_value={"id": "c1", "document_ids": ["d1"]},
            ),
            patch.object(
                rag.crud, "save_message",
                side_effect=_recording_save(saved),
            ),
            patch.object(rag.crud, "get_history", return_value=[]),
            patch.object(rag, "resolve_api_key", return_value="k"),
            patch.object(rag, "GeminiEmbedder"),
            patch.object(rag, "GeminiGenerator") as gen_cls,
            patch.object(rag, "HybridRetriever") as ret_cls,
            patch.object(rag, "usage"),
        ):
            gen_cls.return_value.stream = slow_stream
            ret_cls.return_value.hybrid_search.return_value = []
            stream = rag.stream_chat(
                user, "c1", "q", "Formal", "Strict", assistant_message_id="a1"
            )
            first = await stream.__anext__()
            self.assertEqual(first, {"type": "token", "value": "partial "})
            await stream.aclose()

        stopped = [k for _a, k in saved if k.get("status") == "stopped"]
        self.assertEqual(len(stopped), 1)
        self.assertEqual(stopped[0]["message_id"], "a1")
        self.assertEqual(saved[-1][0][:3], ("c1", "assistant", "partial "))

    async def test_edit_rejects_assistant_message(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}
        with (
            patch.object(rag, "_install"),
            patch.object(
                rag.crud, "get_conversation",
                return_value={"id": "c1", "document_ids": ["d1"]},
            ),
            patch.object(
                rag.crud, "get_message",
                return_value={"id": "m1", "role": "assistant", "content": "a"},
            ),
            patch.object(rag.crud, "delete_messages_from") as delete,
        ):
            events = [
                e async for e in rag.stream_chat(
                    user, "c1", "x", "Formal", "Strict", edit_message_id="m1"
                )
            ]
        delete.assert_not_called()
        self.assertEqual(events[-1]["type"], "error")
        self.assertIn("user messages", events[-1]["message"])

    async def test_failed_generation_persists_error_turn(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}

        async def failing_stream(*_args: Any, **_kwargs: Any):
            raise RuntimeError("Gemini quota or rate limit reached.")
            yield  # pragma: no cover

        saved: list[tuple] = []

        with (
            patch.object(rag, "_install"),
            patch.object(
                rag.crud, "get_conversation",
                return_value={"id": "c1", "document_ids": ["d1"]},
            ),
            patch.object(
                rag.crud, "save_message",
                side_effect=_recording_save(saved),
            ),
            patch.object(rag.crud, "get_history", return_value=[]),
            patch.object(rag, "resolve_api_key", return_value="k"),
            patch.object(rag, "GeminiEmbedder"),
            patch.object(rag, "GeminiGenerator") as gen_cls,
            patch.object(rag, "HybridRetriever") as ret_cls,
            patch.object(rag, "usage"),
        ):
            gen_cls.return_value.stream = failing_stream
            ret_cls.return_value.hybrid_search.return_value = []
            events = [
                e async for e in rag.stream_chat(
                    user, "c1", "q", "Formal", "Strict",
                    assistant_message_id="a1",
                )
            ]

        self.assertEqual(events[-1]["type"], "error")
        self.assertIn("quota", events[-1]["message"].lower())
        # user saved first, then assistant error turn persisted
        self.assertEqual(saved[0][0][1], "user")
        self.assertEqual(saved[1][0][1], "assistant")
        self.assertEqual(saved[1][1]["status"], "error")
        self.assertEqual(saved[1][1]["message_id"], "a1")

    async def test_missing_key_persists_error_without_calling_gemini(self) -> None:
        user = {"user_id": "u1", "email": "e@x", "token": "t"}
        saved: list[tuple] = []
        with (
            patch.object(rag, "_install"),
            patch.object(
                rag.crud, "get_conversation",
                return_value={"id": "c1", "document_ids": ["d1"]},
            ),
            patch.object(
                rag.crud, "save_message",
                side_effect=_recording_save(saved),
            ),
            patch.object(rag, "resolve_api_key", side_effect=ValueError("Missing key")),
            patch.object(rag, "GeminiEmbedder") as embedder_cls,
        ):
            events = [
                e async for e in rag.stream_chat(
                    user, "c1", "q", "Formal", "Strict",
                    assistant_message_id="a1",
                )
            ]

        embedder_cls.assert_not_called()
        self.assertEqual(events[-1], {"type": "error", "message": "Missing key"})
        self.assertEqual(saved[1][1]["status"], "error")


class TestAuthClassification(unittest.TestCase):
    def test_invalid_token_errors_are_401_only(self) -> None:
        self.assertTrue(
            security.is_invalid_token_error(
                auth_errors.AuthApiError("invalid jwt", 401, None)
            )
        )
        self.assertTrue(
            security.is_invalid_token_error(
                auth_errors.AuthInvalidJwtError("bad")
            )
        )

    def test_outage_and_retryable_errors_are_not_invalid(self) -> None:
        self.assertFalse(
            security.is_invalid_token_error(
                auth_errors.AuthApiError("unavailable", 503, None)
            )
        )
        self.assertFalse(
            security.is_invalid_token_error(
                auth_errors.AuthRetryableError("network", 0)
            )
        )
        self.assertFalse(
            security.is_invalid_token_error(ConnectError("dns"))
        )

    def test_refresh_invalid_vs_transient(self) -> None:
        self.assertTrue(
            auth._auth_rejected(
                auth_errors.AuthApiError("Invalid Refresh Token", 400, None)
            )
        )
        self.assertFalse(
            auth._auth_rejected(
                auth_errors.AuthApiError("Service Unavailable", 503, None)
            )
        )
        self.assertFalse(auth._auth_rejected(ConnectError("dns")))


class TestGeneratorRetryPolicy(unittest.IsolatedAsyncioTestCase):
    async def test_quota_error_fails_fast(self) -> None:
        g = generator.GeminiGenerator(api_key="k")
        calls = 0

        async def boom(**_kwargs: Any):
            nonlocal calls
            calls += 1
            raise genai_errors.ClientError(429, {"error": {"message": "quota"}})

        g._client = MagicMock()
        g._client.aio.models.generate_content_stream = boom
        with self.assertRaises(RuntimeError) as caught:
            [t async for t in g._stream_with_retry("p")]
        self.assertEqual(calls, 1)
        self.assertIn("quota", str(caught.exception).lower())

    async def test_transient_error_retries_before_first_token(self) -> None:
        g = generator.GeminiGenerator(api_key="k")
        calls = 0

        class Chunk:
            def __init__(self, text: str) -> None:
                self.text = text

        async def flaky(**_kwargs: Any):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise genai_errors.ServerError(503, {"error": {"message": "down"}})

            async def agen():
                yield Chunk("hi")

            return agen()

        g._client = MagicMock()
        g._client.aio.models.generate_content_stream = flaky
        with patch("rag.generator.asyncio.sleep", return_value=None):
            tokens = [t async for t in g._stream_with_retry("p")]
        self.assertEqual(calls, 2)
        self.assertEqual(tokens, ["hi"])

    async def test_no_retry_after_first_token(self) -> None:
        g = generator.GeminiGenerator(api_key="k")
        calls = 0

        class Chunk:
            def __init__(self, text: str) -> None:
                self.text = text

        async def midstream(**_kwargs: Any):
            nonlocal calls
            calls += 1

            async def agen():
                yield Chunk("first")
                raise genai_errors.ServerError(503, {"error": {"message": "down"}})

            return agen()

        g._client = MagicMock()
        g._client.aio.models.generate_content_stream = midstream
        got: list[str] = []
        with self.assertRaises(RuntimeError):
            async for t in g._stream_with_retry("p"):
                got.append(t)
        self.assertEqual(calls, 1)
        self.assertEqual(got, ["first"])


class TestUsage(unittest.TestCase):
    def test_snapshot_for_unknown_user_is_zero(self) -> None:
        from api.services.usage import UsageTracker

        snap = UsageTracker().snapshot("new-user")
        self.assertEqual((snap["tpm"], snap["rpm"], snap["rpd"]), (0, 0, 0))


if __name__ == "__main__":
    unittest.main(verbosity=2)
