"""Document listing and deletion (upload lives in ``upload_document``)."""

from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from api.security import require_auth
from api.services import rag
from api.sse import sse
from db import crud, database

logger = logging.getLogger("docuchat.documents")

router = APIRouter(tags=["documents"])

_MAX_BYTES = 50 * 1024 * 1024


@router.post("/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    user: dict = Depends(require_auth),
):
    filename = file.filename or "document.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
    data = await file.read()
    if len(data) > _MAX_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50MB).")

    async def event_gen():
        try:
            async for event in rag.ingest_stream(user, filename, data):
                yield sse(event)
        except Exception as exc:  # pragma: no cover - defensive
            logger.exception("Ingestion failed")
            yield sse({"type": "error", "message": f"Processing failed: {exc}"})

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@router.get("/documents")
async def list_documents(user: dict = Depends(require_auth)):
    return await asyncio.to_thread(crud.get_documents, user["user_id"])


@router.delete("/documents/{document_id}")
async def delete_document(
    document_id: str,
    user: dict = Depends(require_auth),
):
    # Listing the caller's own documents doubles as the ownership check (RLS
    # guards the write too) and gives us the storage path to clean up.
    docs = await asyncio.to_thread(crud.get_documents, user["user_id"])
    doc = next((d for d in docs if d["id"] == document_id), None)
    if doc is None:
        raise HTTPException(
            status_code=404, detail="Document not found or access denied."
        )

    await asyncio.to_thread(crud.delete_document, document_id)

    storage_path = doc.get("storage_path")
    if storage_path:
        try:
            supabase = database.get_user_supabase()
            await asyncio.to_thread(
                supabase.storage.from_("documents").remove, [storage_path]
            )
        except Exception as exc:
            # The row is already gone; a stray object is cheaper than a 500.
            logger.info("Storage cleanup skipped [%s]: %s", type(exc).__name__, exc)

    return {"ok": True}
