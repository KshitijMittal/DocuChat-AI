"""Chat streaming endpoint (SSE)."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from api.schemas import ChatRequest
from api.security import require_auth
from api.services import rag
from api.sse import sse

logger = logging.getLogger("docuchat.chat")

router = APIRouter(tags=["chat"])


@router.post("/api/chat")
async def chat(
    req: ChatRequest,
    user: dict = Depends(require_auth),
):
    async def event_gen():
        try:
            async for event in rag.stream_chat(
                user,
                req.conversation_id,
                req.message,
                req.persona,
                req.reasoning,
                edit_message_id=req.edit_message_id,
                message_id=req.message_id,
                assistant_message_id=req.assistant_message_id,
            ):
                yield sse(event)
        except Exception:  # pragma: no cover - defensive
            logger.exception("Chat failed")
            yield sse(
                {"type": "error", "message": "Something went wrong. Try again in a moment."}
            )

    return StreamingResponse(event_gen(), media_type="text/event-stream")
