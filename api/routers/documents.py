"""Document upload endpoint (SSE progress)."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from api.schemas import LoginRequest  # noqa: F401 (kept for parity)
from api.security import require_auth
from api.services import rag
from api.sse import sse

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
