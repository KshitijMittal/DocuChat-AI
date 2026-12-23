"""Regression tests for the polish pass: instant small talk, usage meters,
document previews and legacy chat-title cleanup."""

from __future__ import annotations

import unittest
import uuid
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

from api.routers import documents
from api.services import rag, usage
from db import crud
from rag import generator

USER = {"user_id": "u1", "email": "e@x", "token": "t"}


class _Query:
    def __init__(self, rows: list[dict]) -> None:
        self._rows = rows

    def select(self, *_args: Any) -> "_Query":
        return self

    def eq(self, *_args: Any) -> "_Query":
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> "_Query":
        return self

    def limit(self, *_args: Any) -> "_Query":
        return self

    def execute(self) -> Any:
        return SimpleNamespace(data=self._rows)


class _Client:
    def __init__(self, tables: dict[str, list[dict]]) -> None:
        self._tables = tables

    def table(self, name: str) -> _Query:
        return _Query(self._tables.get(name, []))


class TestSmallTalkFastPath(unittest.IsolatedAsyncioTestCase):
    def test_matches_small_talk_but_not_document_questions(self) -> None:
        self.assertIsNotNone(generator.small_talk_reply("Tell me a joke!"))
        self.assertIsNotNone(generator.small_talk_reply("hello"))
        self.assertIsNone(
            generator.small_talk_reply("Summarize page 3 of the report")
        )
        self.assertIsNone(
            generator.small_talk_reply("What was revenue in 2023?")
        )

    async def test_joke_replies_instantly_without_retrieval_or_model(self) -> None:
        events: list[dict] = []
        with (
            patch.object(rag, "_install"),
            patch.object(
                rag.crud,
                "get_conversation",
                return_value={"id": "c1", "document_ids": ["d1"]},
            ),
            patch.object(rag.crud, "get_history") as history,
            patch.object(rag.crud, "save_message") as save,
            patch.object(rag, "resolve_api_key") as resolve_key,
            patch.object(rag, "HybridRetriever") as retriever,
            patch.object(rag.usage.usage_tracker, "begin_request") as begin,
            patch.object(rag.usage.usage_tracker, "add_tokens") as add_tokens,
        ):
            async for event in rag._stream_turn(
                USER, "c1", "Tell me a joke!", "Friendly", "Balanced"
            ):
                events.append(event)

        self.assertEqual(events[0]["type"], "token")
        self.assertEqual(events[-1], {"type": "done"})
        history.assert_not_called()
        resolve_key.assert_not_called()
        retriever.assert_not_called()
        # Fast path never calls Gemini, so it must not consume API quota.
        begin.assert_not_called()
        add_tokens.assert_not_called()
        self.assertEqual(save.call_count, 2)


class TestUsageTracker(unittest.TestCase):
    def test_meters_count_requests_and_exact_tokens(self) -> None:
        tracker = usage.UsageTracker()
        tracker.begin_request("u1")
        tracker.add_tokens("u1", 80)
        tracker.begin_request("u1")
        tracker.add_tokens("u1", 40)

        snap = tracker.snapshot("u1")
        self.assertEqual(snap["rpm"], 2)
        self.assertEqual(snap["rpd"], 2)
        self.assertEqual(snap["tpm"], 120)
        self.assertEqual(snap["rpm_limit"], usage.settings.RPM_LIMIT)
        self.assertEqual(snap["rpd_limit"], usage.settings.RPD_LIMIT)

    def test_quota_exhaustion_pins_matching_meter_kind(self) -> None:
        tracker = usage.UsageTracker()
        tracker.mark_quota_exhausted(
            "u1", retry_after_s=60, daily=False, kind="tpm"
        )
        snap = tracker.snapshot("u1")
        self.assertEqual(snap["tpm"], snap["tpm_limit"])
        self.assertEqual(snap["rpm"], 0)

        tracker2 = usage.UsageTracker()
        tracker2.mark_quota_exhausted(
            "u2", retry_after_s=60, daily=False, kind="rpm"
        )
        snap2 = tracker2.snapshot("u2")
        self.assertEqual(snap2["rpm"], snap2["rpm_limit"])
        self.assertEqual(snap2["rpd"], 0)

    def test_provider_quota_exhaustion_pins_meter_full(self) -> None:
        tracker = usage.UsageTracker()
        tracker.add_tokens("u1", 40)
        tracker.mark_quota_exhausted("u1", retry_after_s=3600, daily=True)

        snap = tracker.snapshot("u1")
        self.assertEqual(snap["rpd"], snap["rpd_limit"])

        tracker.mark_quota_exhausted("u1", retry_after_s=0.001, daily=False)
        tracker.mark_quota_exhausted("u1", retry_after_s=0.001, daily=True)
        import time

        time.sleep(0.01)
        snap = tracker.snapshot("u1")
        self.assertEqual(snap["rpd"], 0)
        self.assertEqual(snap["rpm"], 0)


class TestGeminiRequestAccounting(unittest.IsolatedAsyncioTestCase):
    async def test_stream_records_actual_usage_metadata_once(self) -> None:
        uid = f"usage-gen-{uuid.uuid4().hex}"
        g = generator.GeminiGenerator(api_key="k", user_id=uid)

        class Chunk:
            def __init__(self, text: str, total: int | None = None) -> None:
                self.text = text
                if total is not None:
                    self.usage_metadata = SimpleNamespace(
                        total_token_count=total,
                        prompt_token_count=7,
                        candidates_token_count=1,
                    )

        async def fake(**_kwargs: Any):
            async def agen():
                yield Chunk("ok", 8)
                yield Chunk("", 8)

            return agen()

        g._client = MagicMock()
        g._client.aio.models.generate_content_stream = fake
        tokens = [t async for t in g._stream_with_retry("p")]
        self.assertEqual(tokens, ["ok"])

        snap = usage.usage_tracker.snapshot(uid)
        self.assertEqual((snap["rpm"], snap["rpd"], snap["tpm"]), (1, 1, 8))


class TestAnswerPolish(unittest.TestCase):
    def test_streaming_filter_removes_greeting_across_chunks(self) -> None:
        f = generator.LeadingGreetingFilter()
        parts = ["Hello", "!", " \U0001F60A Based on", " page 2."]
        out = "".join(f.feed(p) for p in parts) + f.flush()
        self.assertEqual(out, "Based on page 2.")

    def test_filter_keeps_real_hello_world_answer(self) -> None:
        f = generator.LeadingGreetingFilter()
        parts = ["Hello", " world", " is a program."]
        out = "".join(f.feed(p) for p in parts) + f.flush()
        self.assertEqual(out, "Hello world is a program.")

    def test_strip_leading_greeting_variants(self) -> None:
        cases = [
            ("Hello again! Yes.", "Yes."),
            ("Hi there, sure.", "sure."),
            ("Hello! \U0001F60A Done", "Done"),
            ("Based on the report.", "Based on the report."),
        ]
        for raw, expected in cases:
            self.assertEqual(generator.strip_leading_greeting(raw), expected)

    def test_prompt_forbids_greeting_and_asks_for_full_answer(self) -> None:
        prompt = generator.build_system_prompt("Friendly", "Balanced")
        self.assertIn("Never open your answer with a greeting", prompt)
        self.assertNotIn("Be concise", prompt)


class TestDocumentPreview(unittest.IsolatedAsyncioTestCase):
    def test_crud_builds_page_preview(self) -> None:
        client = _Client(
            {
                "documents": [
                    {
                        "id": "d1",
                        "filename": "report.pdf",
                        "total_pages": 12,
                        "total_chunks": 40,
                        "created_at": "2026-01-01T00:00:00Z",
                    }
                ],
                "chunks": [
                    {"page_num": 1, "content": "First page text"},
                    {"page_num": 1, "content": "More of first page"},
                    {"page_num": 2, "content": "Second page text"},
                ],
            }
        )
        with patch.object(crud, "get_user_supabase", return_value=client):
            preview = crud.get_document_preview("d1")

        self.assertIsNotNone(preview)
        assert preview is not None
        self.assertEqual(preview["filename"], "report.pdf")
        self.assertEqual(
            preview["pages"],
            [
                {"page_num": 1, "text": "First page text"},
                {"page_num": 2, "text": "Second page text"},
            ],
        )

    async def test_endpoint_returns_preview_and_404(self) -> None:
        preview = {"id": "d1", "filename": "a.pdf", "pages": []}
        with patch.object(
            documents.crud, "get_document_preview", return_value=preview
        ) as get_preview:
            result = await documents.preview_document("d1", user=USER)
        get_preview.assert_called_once_with("d1")
        self.assertEqual(result, preview)

        with patch.object(
            documents.crud, "get_document_preview", return_value=None
        ):
            with self.assertRaises(HTTPException) as caught:
                await documents.preview_document("nope", user=USER)
        self.assertEqual(caught.exception.status_code, 404)


class TestTitleCleanup(unittest.TestCase):
    def test_legacy_chat_about_prefix_is_stripped(self) -> None:
        self.assertEqual(
            crud._clean_title("Chat about Cloud Computing.pdf"),
            "Cloud Computing.pdf",
        )
        client = _Client(
            {
                "conversations": [
                    {
                        "id": "c1",
                        "user_id": "u1",
                        "title": "Chat about Report.pdf",
                        "document_ids": ["d1"],
                    }
                ]
            }
        )
        with patch.object(crud, "get_user_supabase", return_value=client):
            conv = crud.get_conversation("u1", "c1")
        self.assertEqual(conv["title"], "Report.pdf")  # type: ignore[index]
