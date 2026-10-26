"""Conversation CRUD."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends

from api.schemas import ConversationCreate, ConversationRename
from api.security import require_auth
from db import crud

router = APIRouter(prefix="/conversations", tags=["conversations"])


@router.get("")
async def list_conversations(user: dict = Depends(require_auth)):
    return await asyncio.to_thread(crud.get_conversations, user["user_id"])


@router.get("/{conversation_id}/messages")
async def get_conversation_messages(
    conversation_id: str, user: dict = Depends(require_auth)
):
    # Enforce ownership (RLS also guards this at the DB layer).
    conv = await asyncio.to_thread(
        crud.get_conversation, user["user_id"], conversation_id
    )
    if not conv:
        from fastapi import HTTPException, status

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found or access denied.",
        )
    return await asyncio.to_thread(crud.get_messages, conversation_id)


@router.post("")
async def create_conversation(
    req: ConversationCreate, user: dict = Depends(require_auth)
):
    return await asyncio.to_thread(
        crud.create_conversation, user["user_id"], req.title, req.document_ids
    )


@router.patch("/{conversation_id}")
async def rename_conversation(
    conversation_id: str,
    req: ConversationRename,
    user: dict = Depends(require_auth),
):
    await asyncio.to_thread(crud.rename_conversation, conversation_id, req.title)
    return {"ok": True}


@router.delete("/{conversation_id}")
async def delete_conversation(
    conversation_id: str, user: dict = Depends(require_auth)
):
    await asyncio.to_thread(crud.delete_conversation, conversation_id)
    return {"ok": True}
