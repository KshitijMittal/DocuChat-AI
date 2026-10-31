"""RAG service layer: bridges the existing ``rag/`` engine and ``db/crud.py``
with the FastAPI request model. These functions are tenant-scoped — they rely
on ``db.database.get_user_supabase()`` which is installed per request by the
``require_auth`` dependency (and re-installed here for thread-safety)."""

from __future__ import annotations

import asyncio
import logging
import os
import re

import pymupdf as fitz

from api.services import usage
from db import crud, database
from rag.chunker import chunk_document
from rag.embedder import GeminiEmbedder
from rag.generator import GeminiGenerator
from rag.retriever import HybridRetriever

logger = logging.getLogger("docuchat.rag")


def _install(user: dict) -> None:
    database.set_user_supabase(
        database.build_user_supabase(user["token"])
    )


def resolve_api_key(user_id: str) -> str:
    """Prefer the user's BYOK key; fall back to the owner key."""
    try:
        profile = crud.get_profile(user_id)
        byok = (profile or {}).get("custom_gemini_key")
        if byok:
            return byok
    except Exception as exc:  # never block on a profile read failure
        logger.warning("Could not read profile key: %s", exc)
    owner = os.environ.get("GOOGLE_API_KEY")
    if not owner:
        raise ValueError(
            "Missing GOOGLE_API_KEY. Add it to .env / HF secrets, or supply "
            "your own key via Settings (BYOK)."
        )
    return owner


def _extract(pdf_bytes: bytes) -> tuple[int, str]:
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    page_count = doc.page_count
    full_text = ""
    for i in range(1, page_count + 1):
        full_text += f"\n--- PAGE {i} ---\n{doc[i - 1].get_text()}"
    return page_count, full_text


_PAGE_MARKER = re.compile(r"^--- PAGE \d+ ---$", re.MULTILINE)


def _has_text(full_text: str) -> bool:
    """True when extraction found real text, not just the page markers."""
    return len(_PAGE_MARKER.sub("", full_text).strip()) >= 20


async def ingest_stream(user: dict, filename: str, pdf_bytes: bytes):
    """Async generator yielding SSE dict events for PDF ingestion."""
    _install(user)
    user_id = user["user_id"]

    page_count, full_text = await asyncio.to_thread(_extract, pdf_bytes)
    yield {"type": "progress", "step": 0}

    # A scanned/handwritten PDF yields page markers and nothing else. Embedding
    # it would burn quota and store a document that can never answer a question.
    if not _has_text(full_text):
        yield {
            "type": "error",
            "message": (
                "No extractable text in this PDF - it is probably scanned or "
                "handwritten. OCR is not supported."
            ),
        }
        return

    chunks = await asyncio.to_thread(chunk_document, full_text, {})
    chunk_count = len(chunks)
    yield {"type": "progress", "step": 1}

    api_key = await asyncio.to_thread(resolve_api_key, user_id)
    embedder = GeminiEmbedder(api_key=api_key)
    chunks = await asyncio.to_thread(embedder.embed_chunks, chunks)
    yield {"type": "progress", "step": 2}

    storage_path: str | None = f"{user_id}/{filename}"
    try:
        supabase = database.get_user_supabase()
        await asyncio.to_thread(
            supabase.storage.from_("documents").upload,
            storage_path,
            pdf_bytes,
            {"content-type": "application/pdf"},
        )
    except Exception as exc:
        logger.info("Storage upload skipped [%s]: %s", type(exc).__name__, exc)
        storage_path = None  # never record a path that was not written

    doc_record = await asyncio.to_thread(
        crud.create_document, user_id, filename, page_count, chunk_count,
        storage_path,
    )
    doc_id = doc_record["id"]
    await asyncio.to_thread(crud.store_chunks, chunks, doc_id)
    yield {"type": "progress", "step": 3}

    conv = await asyncio.to_thread(
        crud.create_conversation, user_id, f"Chat about {filename}", [doc_id]
    )
    conv_id = conv["id"]
    yield {"type": "progress", "step": 4}

    # Warm up the retriever so the first question is snappy.
    try:
        await asyncio.to_thread(
            HybridRetriever, doc_ids=[doc_id], embedder=embedder
        )
    except Exception:  # pragma: no cover - non-fatal
        pass
    yield {"type": "progress", "step": 5}

    yield {
        "type": "done",
        "document_id": doc_id,
        "conversation_id": conv_id,
        "page_count": page_count,
        "chunk_count": chunk_count,
    }


def _serialize_source(chunk: dict, index: int) -> dict:
    return {
        "index": index,
        "filename": chunk.get("filename", "Document"),
        "page_num": chunk.get("page_num", "?"),
        "score": round(float(chunk.get("hybrid_score", 0.0)), 2),
        "content": (chunk.get("parent_content") or chunk.get("content", ""))[:500],
    }


async def stream_chat(
    user: dict,
    conversation_id: str,
    query: str,
    persona: str,
    reasoning: str,
):
    """Async generator yielding SSE dict events for a chat turn."""
    _install(user)
    user_id = user["user_id"]

    conv = crud.get_conversation(user_id, conversation_id)
    if not conv:
        yield {"type": "error", "message": "Conversation not found or access denied."}
        return

    doc_ids = conv.get("document_ids") or []
    if not doc_ids:
        # Unscoped conversation: search the user's whole library.
        docs = await asyncio.to_thread(crud.get_documents, user_id)
        doc_ids = [d["id"] for d in docs]

    api_key = await asyncio.to_thread(resolve_api_key, user_id)
    embedder = GeminiEmbedder(api_key=api_key)
    generator = GeminiGenerator(api_key=api_key)

    chunks: list[dict] = []
    if doc_ids:
        try:
            retriever = HybridRetriever(doc_ids=doc_ids, embedder=embedder)
            chunks = await asyncio.to_thread(retriever.hybrid_search, query, k=5)
        except Exception as exc:
            logger.exception("Hybrid search failed")
            yield {"type": "error", "message": f"Search error: {exc}"}
            return
    if not chunks:
        logger.warning(
            "No chunks retrieved for query %r over documents %s", query, doc_ids
        )

    history = []
    try:
        history = await asyncio.to_thread(crud.get_history, conversation_id, limit=6)
    except Exception as exc:
        logger.warning("Could not load history: %s", exc)

    full: list[str] = []
    try:
        async for token in generator.stream(
            query, chunks, history, persona=persona, reasoning=reasoning
        ):
            full.append(token)
            yield {"type": "token", "value": token}
    except Exception as exc:
        logger.exception("Streaming generation failed")
        yield {"type": "error", "message": f"Response error: {exc}"}
        return

    content = "".join(full)
    sources = [_serialize_source(c, i) for i, c in enumerate(chunks, start=1)]
    yield {"type": "sources", "value": sources}

    try:
        await asyncio.to_thread(crud.save_message, conversation_id, "user", query)
        await asyncio.to_thread(
            crud.save_message,
            conversation_id,
            "assistant",
            content,
            sources=sources if sources else None,
        )
    except Exception as exc:
        logger.warning("Could not persist messages: %s", exc)

    usage.usage_tracker.record(user_id, len(content))
    yield {"type": "done"}
