"""Chat SSE streaming and conversation CRUD, with auth and Gemini mocked."""

from __future__ import annotations

import json
from typing import Any, AsyncIterator
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.main import app
from api.routers import conversations
from api.security import require_auth
from api.services import rag

USER = {"user_id": "u1", "email": "e@x", "token": "t"}
CHAT_BODY = {
    "conversation_id": "c1",
    "message": "hi",
    "persona": "Formal",
    "reasoning": "Strict",
}


def _client() -> TestClient:
    app.dependency_overrides[require_auth] = lambda: USER
    return TestClient(app)


def _events(res: Any) -> list[dict]:
    return [
        json.loads(line[len("data: "):])
        for line in res.text.splitlines()
        if line.startswith("data: ")
    ]


class TestChatSSE:
    def teardown_method(self) -> None:
        app.dependency_overrides.clear()

    def test_streams_token_frames_then_done(self) -> None:
        async def fake_stream(*_args: Any, **_kwargs: Any) -> AsyncIterator[dict]:
            yield {"type": "token", "value": "Hel"}
            yield {"type": "token", "value": "lo"}
            yield {"type": "done"}

        with patch.object(rag, "stream_chat", fake_stream):
            res = _client().post("/api/chat", json=CHAT_BODY)

        assert res.status_code == 200
        assert res.headers["content-type"].startswith("text/event-stream")
        assert _events(res) == [
            {"type": "token", "value": "Hel"},
            {"type": "token", "value": "lo"},
            {"type": "done"},
        ]

    def test_failure_is_reported_as_an_error_frame(self) -> None:
        async def boom(*_args: Any, **_kwargs: Any) -> AsyncIterator[dict]:
            raise RuntimeError("gemini down")
            yield  # pragma: no cover - keeps this an async generator

        with patch.object(rag, "stream_chat", boom):
            res = _client().post("/api/chat", json=CHAT_BODY)

        assert res.status_code == 200
        assert _events(res) == [
            {
                "type": "error",
                "message": "Something went wrong. Try again in a moment.",
            }
        ]


class TestConversations:
    def teardown_method(self) -> None:
        app.dependency_overrides.clear()

    def test_list_returns_rows(self) -> None:
        rows = [{"id": "c1", "title": "T", "document_ids": [], "created_at": "x"}]
        with patch.object(conversations.crud, "get_conversations", return_value=rows):
            res = _client().get("/conversations")

        assert res.status_code == 200
        assert res.json() == rows

    def test_create_passes_document_ids(self) -> None:
        with patch.object(
            conversations.crud, "create_conversation", return_value={"id": "c1"}
        ) as create:
            res = _client().post(
                "/conversations", json={"title": "T", "document_ids": ["d1"]}
            )

        assert res.status_code == 200
        create.assert_called_once_with("u1", "T", ["d1"])

    def test_rename(self) -> None:
        with patch.object(
            conversations.crud, "rename_conversation"
        ) as rename:
            res = _client().patch("/conversations/c1", json={"title": "New"})

        assert res.json() == {"ok": True}
        rename.assert_called_once_with("c1", "New")

    def test_delete(self) -> None:
        with patch.object(
            conversations.crud, "delete_conversation"
        ) as delete:
            res = _client().delete("/conversations/c1")

        assert res.json() == {"ok": True}
        delete.assert_called_once_with("c1")

    def test_messages_404_when_conversation_not_owned(self) -> None:
        with patch.object(conversations.crud, "get_conversation", return_value=None):
            res = _client().get("/conversations/c1/messages")

        assert res.status_code == 404

    def test_messages_returns_stored_sources(self) -> None:
        msgs = [
            {"role": "user", "content": "hi", "sources": None},
            {"role": "assistant", "content": "yo [1]", "sources": [{"index": 1}]},
        ]
        with (
            patch.object(conversations.crud, "get_conversation", return_value={"id": "c1"}),
            patch.object(conversations.crud, "get_messages", return_value=msgs),
        ):
            res = _client().get("/conversations/c1/messages")

        assert res.status_code == 200
        assert res.json() == msgs
