"""RAG service layer: bridges the existing ``rag/`` engine and ``db/crud.py``
with the FastAPI request model. These functions are tenant-scoped — they rely
on ``db.database.get_user_supabase()`` which is installed per request by the
``require_auth`` dependency (and re-installed here for thread-safety)."""

from __future__ import annotations

import asyncio
import logging
import os
import re
import time
import uuid
from typing import Optional

import pymupdf as fitz

from api.services import usage
from db import crud, database
from rag.chunker import chunk_document
from rag.embedder import GeminiEmbedder
from rag.generator import (
    GeminiGenerator,
    GeminiQuotaError,
    LeadingGreetingFilter,
    _is_quota_error,
    classify_gemini_error,
    fallback_document_intro,
    fallback_followups,
    small_talk_reply,
)
from rag.retriever import HybridRetriever

logger = logging.getLogger("docuchat.rag")

_RETRIEVAL_TIMEOUT_S = float(os.environ.get("RAG_RETRIEVAL_TIMEOUT_S", "30"))
_AUX_TIMEOUT_S = float(os.environ.get("GEMINI_AUX_TIMEOUT_S", "10"))
_INTRO_TIMEOUT_S = float(os.environ.get("GEMINI_INTRO_TIMEOUT_S", "12"))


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
            "Missing GOOGLE_API_KEY. Add it to .env / hosting env vars, or "
            "supply your own key via Settings (BYOK)."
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


def _plain_sample(full_text: str, limit: int = 3500) -> str:
    return " ".join(_PAGE_MARKER.sub(" ", full_text).split())[:limit]


def _embedding_error_message(exc: BaseException) -> str:
    if isinstance(exc, ValueError) and str(exc):
        return str(exc)
    message = classify_gemini_error(exc)[1].strip()
    return message or "Could not process this document right now. Try again in a moment."


async def _document_intro(
    api_key: str,
    filename: str,
    full_text: str,
    page_count: int,
    user_id: Optional[str] = None,
) -> tuple[str, list[str]]:
    fallback_desc, fallback_qs = fallback_document_intro(
        filename, full_text, page_count
    )
    try:
        generator = GeminiGenerator(api_key=api_key, user_id=user_id)
        desc, followups = await asyncio.wait_for(
            generator.document_intro(
                filename, _plain_sample(full_text), page_count
            ),
            timeout=_INTRO_TIMEOUT_S,
        )
        desc = " ".join((desc or "").split())
        if desc:
            return desc, followups or fallback_qs
    except Exception as exc:
        logger.warning(
            "Document intro skipped [%s]: %s", type(exc).__name__, exc
        )
    return fallback_desc, fallback_qs


async def _followups_for(
    generator: GeminiGenerator,
    query: str,
    content: str,
    sources: list[dict],
    history: list[dict],
    chunks: list[dict],
) -> list[str]:
    try:
        suggested = await asyncio.wait_for(
            generator.suggest_followups(query, content, chunks, history),
            timeout=_AUX_TIMEOUT_S,
        )
        if isinstance(suggested, list):
            clean = [
                q.strip()
                for q in suggested
                if isinstance(q, str) and q.strip()
            ][:3]
            if clean:
                return clean
    except Exception as exc:
        logger.info(
            "Follow-up suggestions skipped [%s]: %s", type(exc).__name__, exc
        )
    return fallback_followups(query, sources, history)


async def ingest_stream(  # noqa: C901 - ordered SSE pipeline
    user: dict,
    filename: str,
    pdf_bytes: bytes,
    conversation_id: Optional[str] = None,
):
    """Async generator yielding SSE dict events for PDF ingestion.

    When *conversation_id* is supplied the document is bound to that existing
    chat; otherwise a new chat is created for it (title = filename).
    """
    _install(user)
    user_id = user["user_id"]
    t0 = time.perf_counter()

    if conversation_id:
        existing = await asyncio.to_thread(
            crud.get_conversation, user_id, conversation_id
        )
        if not existing:
            yield {
                "type": "error",
                "message": "Conversation not found or access denied.",
            }
            return

    try:
        page_count, full_text = await asyncio.to_thread(_extract, pdf_bytes)
    except Exception as exc:
        logger.info("PDF extraction failed [%s]: %s", type(exc).__name__, exc)
        yield {
            "type": "error",
            "message": "Could not read this PDF. Make sure it is a valid PDF and try again.",
        }
        return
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

    t_chunk = time.perf_counter()
    try:
        chunks = await asyncio.to_thread(chunk_document, full_text, {})
    except Exception:
        logger.exception("Chunking failed")
        yield {
            "type": "error",
            "message": "Could not split this PDF into searchable sections. Try another PDF.",
        }
        return
    if not chunks:
        yield {
            "type": "error",
            "message": "No readable sections were found in this PDF.",
        }
        return
    chunk_count = len(chunks)
    yield {"type": "progress", "step": 1}

    t_embed = time.perf_counter()
    embeddings_ready = True
    try:
        api_key = await asyncio.to_thread(resolve_api_key, user_id)
        embedder = GeminiEmbedder(api_key=api_key, user_id=user_id)
        try:
            chunks = await asyncio.to_thread(embedder.embed_chunks, chunks)
        except Exception as exc:
            if not _is_quota_error(exc):
                raise
            embeddings_ready = False
            # Embedding quota is separate from text-generation quota. Store the
            # document anyway; keyword search can retrieve its chunks now.
            logger.warning(
                "Embedding quota unavailable; storing %d chunk(s) without vectors: %s",
                chunk_count,
                type(exc).__name__,
            )
    except Exception as exc:
        logger.exception("Embedding failed [%s]", type(exc).__name__)
        yield {
            "type": "error",
            "message": _embedding_error_message(exc),
        }
        return
    embed_ms = (time.perf_counter() - t_embed) * 1000
    yield {"type": "progress", "step": 2}

    # Unique per upload: two PDFs with the same filename must not overwrite
    # each other's stored object (which would break earlier previews).
    storage_path: str | None = f"{user_id}/{uuid.uuid4().hex}/{filename}"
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

    try:
        doc_record = await asyncio.to_thread(
            crud.create_document, user_id, filename, page_count, chunk_count,
            storage_path, "ready" if embeddings_ready else "failed",
        )
        doc_id = doc_record["id"]
        await asyncio.to_thread(crud.store_chunks, chunks, doc_id)
        if conversation_id:
            await asyncio.to_thread(
                crud.attach_document, conversation_id, doc_id
            )
            conv_id = conversation_id
        else:
            conv = await asyncio.to_thread(
                crud.create_conversation, user_id, filename, [doc_id]
            )
            conv_id = conv["id"]
    except Exception:
        logger.exception("Could not persist ingested document")
        yield {
            "type": "error",
            "message": "Could not save this document right now. Try again in a moment.",
        }
        return
    yield {"type": "progress", "step": 3}
    yield {"type": "progress", "step": 4}

    # Warm up the retriever so the first question is snappy.
    try:
        await asyncio.to_thread(
            HybridRetriever, doc_ids=[doc_id], embedder=embedder
        )
    except Exception:  # pragma: no cover - non-fatal
        pass

    intro_text, intro_followups = await _document_intro(
        api_key, filename, full_text, page_count, user_id=user_id
    )
    intro_id = str(uuid.uuid4())
    try:
        await asyncio.to_thread(
            crud.save_message,
            conv_id,
            "assistant",
            intro_text,
            followups=intro_followups or None,
            message_id=intro_id,
        )
    except Exception:
        logger.exception("Could not persist document intro")
    yield {"type": "progress", "step": 5}

    logger.info(
        "ingest timing file=%s pages=%d chunks=%d chunk_ms=%.0f embed_ms=%.0f total_ms=%.0f",
        filename,
        page_count,
        chunk_count,
        (t_embed - t_chunk) * 1000,
        embed_ms,
        (time.perf_counter() - t0) * 1000,
    )
    yield {
        "type": "done",
        "document_id": doc_id,
        "conversation_id": conv_id,
        "page_count": page_count,
        "chunk_count": chunk_count,
        "intro": intro_text,
        "followups": intro_followups,
        "intro_message_id": intro_id,
    }


def _serialize_source(chunk: dict, index: int) -> dict:
    return {
        "index": index,
        "document_id": chunk.get("document_id") or "",
        "filename": chunk.get("filename", "Document"),
        "page_num": chunk.get("page_num", "?"),
        "score": round(float(chunk.get("hybrid_score", 0.0)), 2),
        "content": (chunk.get("parent_content") or chunk.get("content", ""))[:500],
    }


async def _save_assistant(
    conversation_id: str,
    content: str,
    *,
    sources: Optional[list] = None,
    error: Optional[str] = None,
    status: Optional[str] = None,
    message_id: Optional[str] = None,
) -> None:
    try:
        await asyncio.to_thread(
            crud.save_message,
            conversation_id,
            "assistant",
            content,
            sources=sources,
            message_id=message_id,
            error=error,
            status=status,
        )
    except Exception:
        logger.exception("Could not persist assistant message")


async def _stream_turn(  # noqa: C901 - ordered SSE event pipeline
    user: dict,
    conversation_id: str,
    query: str,
    persona: str,
    reasoning: str,
    *,
    edit_message_id: Optional[str] = None,
    message_id: Optional[str] = None,
    assistant_message_id: Optional[str] = None,
):
    """Async generator yielding SSE dict events for a chat turn."""
    _install(user)
    user_id = user["user_id"]
    t0 = time.perf_counter()

    query = (query or "").strip()
    if not query:
        yield {"type": "error", "message": "Message cannot be empty."}
        return

    try:
        conv = await asyncio.to_thread(
            crud.get_conversation, user_id, conversation_id
        )
    except Exception:
        logger.exception("Could not load conversation")
        yield {
            "type": "error",
            "message": "Could not load this conversation. Check your connection and try again.",
        }
        return
    if not conv:
        yield {"type": "error", "message": "Conversation not found or access denied."}
        return

    if edit_message_id:
        try:
            target = await asyncio.to_thread(
                crud.get_message, conversation_id, edit_message_id
            )
            if not target:
                yield {
                    "type": "error",
                    "message": "Message not found in this conversation.",
                }
                return
            if target.get("role") != "user":
                yield {
                    "type": "error",
                    "message": "Only user messages can be edited.",
                }
                return
            removed = await asyncio.to_thread(
                crud.delete_messages_from, conversation_id, edit_message_id
            )
            if not removed:
                yield {
                    "type": "error",
                    "message": "Message not found in this conversation.",
                }
                return
        except Exception:
            logger.exception("Could not prepare edited message")
            yield {
                "type": "error",
                "message": "Could not edit this message right now. Try again.",
            }
            return

    # Documents are strictly bound to their chat — never fall back to the
    # user's whole library. Small talk skips history/retrieval/model entirely
    # so it replies as fast as the database round-trips allow.
    doc_ids = conv.get("document_ids") or []
    reply = small_talk_reply(query) if doc_ids else None
    if reply is not None:
        try:
            await asyncio.to_thread(
                crud.save_message,
                conversation_id,
                "user",
                query,
                message_id=message_id,
            )
        except Exception:
            logger.exception("Could not persist user message")
            yield {
                "type": "error",
                "message": "Could not save your message. Check your connection and try again.",
            }
            return
        followups = fallback_followups(
            query, filename=str(conv.get("title") or "") or None
        )
        yield {"type": "token", "value": reply}
        try:
            await asyncio.to_thread(
                crud.save_message,
                conversation_id,
                "assistant",
                reply,
                message_id=assistant_message_id,
                followups=followups or None,
            )
        except Exception as exc:
            logger.warning("Could not persist messages: %s", exc)
        if followups:
            yield {"type": "followups", "value": followups}
        logger.info(
            "chat fast-path conversation=%s total_ms=%.0f",
            conversation_id,
            (time.perf_counter() - t0) * 1000,
        )
        yield {"type": "done"}
        return

    # History is loaded BEFORE saving this turn so the just-typed user message
    # is not duplicated in the prompt context.
    t_history = time.perf_counter()
    history = []
    try:
        history = await asyncio.to_thread(
            crud.get_history, conversation_id, limit=6
        )
    except Exception as exc:
        logger.warning("Could not load history: %s", exc)
    history_s = time.perf_counter() - t_history

    # Persist the user turn immediately so a reload keeps it even if the
    # model errors out or the user stops the answer.
    try:
        await asyncio.to_thread(
            crud.save_message,
            conversation_id,
            "user",
            query,
            message_id=message_id,
        )
    except Exception:
        logger.exception("Could not persist user message")
        yield {
            "type": "error",
            "message": "Could not save your message. Check your connection and try again.",
        }
        return
    t_saved = time.perf_counter()

    if not doc_ids:
        msg = (
            "This chat has no document yet. Upload a PDF to start asking "
            "questions."
        )
        await _save_assistant(
            conversation_id, "", error=msg, status="error",
            message_id=assistant_message_id,
        )
        yield {"type": "error", "message": msg}
        return

    try:
        api_key = await asyncio.to_thread(resolve_api_key, user_id)
    except Exception as exc:
        msg = str(exc) or "Missing Gemini API key. Add one in Settings."
        await _save_assistant(
            conversation_id, "", error=msg, status="error",
            message_id=assistant_message_id,
        )
        yield {"type": "error", "message": msg}
        return

    try:
        embedder = GeminiEmbedder(api_key=api_key, user_id=user_id)
        generator = GeminiGenerator(api_key=api_key, user_id=user_id)
    except Exception:
        logger.exception("Could not initialise Gemini client")
        msg = "Could not start the model client. Check your connection and try again."
        await _save_assistant(
            conversation_id, "", error=msg, status="error",
            message_id=assistant_message_id,
        )
        yield {"type": "error", "message": msg}
        return

    t_retrieve = time.perf_counter()
    chunks: list[dict] = []
    try:
        retriever = HybridRetriever(doc_ids=doc_ids, embedder=embedder)
        chunks = await asyncio.wait_for(
            asyncio.to_thread(retriever.hybrid_search, query, k=5),
            timeout=_RETRIEVAL_TIMEOUT_S,
        )
    except asyncio.TimeoutError:
        logger.warning(
            "Retrieval timed out after %.1fs", _RETRIEVAL_TIMEOUT_S
        )
        msg = "Document search timed out. Try again."
        await _save_assistant(
            conversation_id, "", error=msg, status="error",
            message_id=assistant_message_id,
        )
        yield {"type": "error", "message": msg}
        return
    except Exception:
        logger.exception("Hybrid search failed")
        msg = "Search failed. Try again in a moment."
        await _save_assistant(
            conversation_id, "", error=msg, status="error",
            message_id=assistant_message_id,
        )
        yield {"type": "error", "message": msg}
        return
    retrieval_s = time.perf_counter() - t_retrieve
    if not chunks:
        logger.warning(
            "No chunks retrieved for query %r over documents %s",
            query,
            doc_ids,
        )

    full: list[str] = []
    first_token_s: Optional[float] = None
    t_gen = time.perf_counter()
    try:
        greeting = LeadingGreetingFilter()
        async for token in generator.stream(
            query, chunks, history, persona=persona, reasoning=reasoning
        ):
            token = greeting.feed(token)
            if not token:
                continue
            if first_token_s is None:
                first_token_s = time.perf_counter() - t_gen
            full.append(token)
            yield {"type": "token", "value": token}
        tail = greeting.flush()
        if tail:
            if first_token_s is None:
                first_token_s = time.perf_counter() - t_gen
            full.append(tail)
            yield {"type": "token", "value": tail}
    except Exception as exc:
        logger.exception("Streaming generation failed")
        if isinstance(exc, GeminiQuotaError):
            usage.usage_tracker.mark_quota_exhausted(
                user_id,
                retry_after_s=exc.retry_after_s,
                daily=exc.daily,
                kind=getattr(exc, "kind", None),
            )
        msg = (
            str(exc)
            if isinstance(exc, (RuntimeError, ValueError)) and str(exc)
            else "Could not generate an answer right now. Try again."
        )
        await _save_assistant(
            conversation_id,
            "".join(full),
            error=msg,
            status="error",
            message_id=assistant_message_id,
        )
        yield {"type": "error", "message": msg}
        return
    gen_s = time.perf_counter() - t_gen

    content = "".join(full)
    if not content.strip():
        msg = "Gemini returned an empty response. Try rephrasing the question."
        await _save_assistant(
            conversation_id, "", error=msg, status="error",
            message_id=assistant_message_id,
        )
        yield {"type": "error", "message": msg}
        return

    sources = [_serialize_source(c, i) for i, c in enumerate(chunks, start=1)]
    # Generate before persisting so stopping mid-generation still saves the full
    # streamed answer once via stream_chat's stopped-turn path.
    followups = await _followups_for(
        generator, query, content, sources, history, chunks
    )
    try:
        await asyncio.to_thread(
            crud.save_message,
            conversation_id,
            "assistant",
            content,
            sources=sources if sources else None,
            message_id=assistant_message_id,
            followups=followups or None,
        )
    except Exception as exc:
        logger.warning("Could not persist messages: %s", exc)
    yield {"type": "sources", "value": sources}
    if followups:
        yield {"type": "followups", "value": followups}

    logger.info(
        "chat timing conversation=%s user_saved_ms=%.0f retrieval_ms=%.0f "
        "history_ms=%.0f first_token_ms=%s generation_ms=%.0f total_ms=%.0f",
        conversation_id,
        (t_saved - t0) * 1000,
        retrieval_s * 1000,
        history_s * 1000,
        f"{first_token_s * 1000:.0f}" if first_token_s is not None else "n/a",
        gen_s * 1000,
        (time.perf_counter() - t0) * 1000,
    )
    yield {"type": "done"}


_STOP_PERSISTS: set[asyncio.Task] = set()


def _forget_stop_persist(task: asyncio.Task) -> None:
    _STOP_PERSISTS.discard(task)
    if not task.cancelled():
        exc = task.exception()
        if exc is not None:
            logger.error("Could not persist stopped answer", exc_info=exc)


async def stream_chat(
    user: dict,
    conversation_id: str,
    query: str,
    persona: str,
    reasoning: str,
    *,
    edit_message_id: Optional[str] = None,
    message_id: Optional[str] = None,
    assistant_message_id: Optional[str] = None,
):
    """Wrap ``_stream_turn`` so a stop at ANY stage (even during retrieval or
    before the first token) persists the stopped assistant turn for reload."""
    partial = ""
    saved = False
    try:
        async for event in _stream_turn(
            user,
            conversation_id,
            query,
            persona,
            reasoning,
            edit_message_id=edit_message_id,
            message_id=message_id,
            assistant_message_id=assistant_message_id,
        ):
            kind = event.get("type")
            if kind == "token":
                partial += event.get("value", "")
            elif kind in ("sources", "done", "error"):
                saved = True
            yield event
    except (asyncio.CancelledError, GeneratorExit):
        if not saved:
            logger.info(
                "chat stopped conversation=%s chars=%d",
                conversation_id,
                len(partial),
            )
            persist = asyncio.create_task(
                _save_assistant(
                    conversation_id,
                    partial,
                    status="stopped",
                    message_id=assistant_message_id,
                )
            )
            _STOP_PERSISTS.add(persist)
            persist.add_done_callback(_forget_stop_persist)
            try:
                await asyncio.shield(persist)
            except asyncio.CancelledError:
                # The save is shielded and tracked, so it still finishes.
                pass
        raise
