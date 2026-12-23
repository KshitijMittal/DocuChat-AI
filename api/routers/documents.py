"""Document listing and deletion (upload lives in ``upload_document``)."""

from __future__ import annotations

import asyncio
import logging
import os

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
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
    conversation_id: str | None = Form(None),
    user: dict = Depends(require_auth),
):
    # Store only the basename so a crafted name cannot add storage path segments.
    filename = (
        os.path.basename((file.filename or "").replace("\\", "/")).strip()[:200]
        or "document.pdf"
    )
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
    data = await file.read(_MAX_BYTES + 1)
    if len(data) > _MAX_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50MB).")

    async def event_gen():
        try:
            async for event in rag.ingest_stream(
                user, filename, data, conversation_id=conversation_id or None
            ):
                yield sse(event)
        except Exception:  # pragma: no cover - defensive
            logger.exception("Ingestion failed")
            yield sse(
                {"type": "error", "message": "Processing failed. Try again in a moment."}
            )

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@router.get("/documents")
async def list_documents(user: dict = Depends(require_auth)):
    return await asyncio.to_thread(crud.get_documents, user["user_id"])


@router.get("/documents/{document_id}/preview")
async def preview_document(
    document_id: str,
    user: dict = Depends(require_auth),
):
    preview = await asyncio.to_thread(
        crud.get_document_preview, document_id
    )
    if preview is None:
        raise HTTPException(
            status_code=404, detail="Document not found or access denied."
        )
    return preview


@router.get("/documents/{document_id}/file")
async def get_document_file(
    document_id: str,
    user: dict = Depends(require_auth),
):
    """Stream the caller's original PDF inline for the full-document viewer.

    The row lookup runs on the user-scoped client (RLS limits it to the owner)
    and the storage download runs under the same user JWT (bucket RLS checks
    the user id folder), so another tenant's id yields a 404. Legacy rows
    uploaded before storage_path was recorded are served from their original
    ``{user_id}/{filename}`` object.
    """
    doc = await asyncio.to_thread(crud.get_document, document_id)
    if not doc:
        raise HTTPException(
            status_code=404, detail="Document not found or access denied."
        )
    paths: list[str] = []
    storage_path = doc.get("storage_path")
    if storage_path:
        paths.append(storage_path)
    filename = os.path.basename(
        str(doc.get("filename") or "").replace("\\", "/")
    ).strip()
    if filename and user.get("user_id"):
        legacy = f"{user['user_id']}/{filename}"
        if legacy not in paths:
            paths.append(legacy)

    supabase = None
    for path in paths:
        try:
            if supabase is None:
                supabase = database.get_user_supabase()
            data = await asyncio.to_thread(
                supabase.storage.from_("documents").download, path
            )
        except Exception as exc:
            logger.warning(
                "Document file download failed [%s]: %s",
                type(exc).__name__,
                exc,
            )
            continue
        if not isinstance(data, (bytes, bytearray)) or not data:
            continue
        return Response(
            content=bytes(data),
            media_type="application/pdf",
            headers={
                "Content-Disposition": 'inline; filename="document.pdf"',
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
            },
        )
    raise HTTPException(
        status_code=404, detail="PDF file is not available for this document."
    )


@router.delete("/documents/{document_id}")
async def delete_document(
    document_id: str,
    user: dict = Depends(require_auth),
):
    # RLS scopes the lookup to the caller, so a miss is either an unknown id
    # or someone else's document; both are a 404. The row also carries the
    # storage path the listing deliberately omits.
    doc = await asyncio.to_thread(crud.get_document, document_id)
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
