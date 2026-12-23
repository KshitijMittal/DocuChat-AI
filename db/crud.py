"""
All database operations.

Each function is a thin wrapper around the Supabase Python SDK. No ORM — direct
table operations for simplicity and performance.

Every tenant-facing call uses ``get_user_supabase`` so that Supabase Row-Level
Security (configured in ``sql/schema.sql``) enforces per-user isolation. The
``user_id`` is still passed explicitly where the schema requires it as a
NOT NULL foreign key.
"""

from __future__ import annotations

import logging
import re
from typing import List, Optional, cast

from db.database import get_admin_supabase, get_user_supabase

logger = logging.getLogger(__name__)


def _clean_title(title: str) -> str:
    """Drop the legacy generated prefix ("Chat about report.pdf")."""
    return re.sub(r"^Chat about[\s:]+", "", title or "", flags=re.IGNORECASE).strip() or title


# ──────────────────────────────────────────────
# Documents
# ──────────────────────────────────────────────


def create_document(
    user_id: str,
    filename: str,
    total_pages: int,
    total_chunks: int,
    storage_path: Optional[str] = None,
    status: str = "ready",
) -> dict:
    """Create a document record owned by *user_id*."""
    supabase = get_user_supabase()
    result = (
        supabase.table("documents")
        .insert(
            {
                "user_id": user_id,
                "filename": filename,
                "storage_path": storage_path,
                "total_pages": total_pages,
                "total_chunks": total_chunks,
                "status": status,
            }
        )
        .execute()
    )
    return cast(dict, result.data[0])


def get_documents(user_id: str) -> List[dict]:
    """List the calling user's documents, newest first."""
    supabase = get_user_supabase()
    result = (
        supabase.table("documents")
        .select("id,filename,total_pages,total_chunks,created_at")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .execute()
    )
    return cast(List[dict], result.data)


def get_document(document_id: str) -> Optional[dict]:
    """Return one of the caller's documents with its storage path, or None."""
    supabase = get_user_supabase()
    result = (
        supabase.table("documents")
        .select("id,storage_path,filename")
        .eq("id", document_id)
        .limit(1)
        .execute()
    )
    rows = result.data or []
    return cast(Optional[dict], rows[0] if rows else None)


def get_document_preview(
    document_id: str, max_pages: int = 3, max_chars: int = 1200
) -> Optional[dict]:
    """Return document metadata plus a short extracted-text preview."""
    supabase = get_user_supabase()
    rows = (
        supabase.table("documents")
        .select("id,filename,total_pages,total_chunks,created_at")
        .eq("id", document_id)
        .limit(1)
        .execute()
    ).data or []
    if not rows:
        return None
    doc = dict(cast(dict, rows[0]))
    chunk_rows = (
        supabase.table("chunks")
        .select("page_num,content,parent_content")
        .eq("document_id", document_id)
        .order("page_num", desc=False)
        .limit(24)
        .execute()
    ).data or []
    pages: list[dict] = []
    seen: set = set()
    for row in cast(List[dict], chunk_rows):
        page = row.get("page_num")
        if page in seen:
            continue
        raw = row.get("parent_content") or row.get("content") or ""
        text = " ".join(str(raw).split())
        if not text:
            continue
        seen.add(page)
        pages.append({"page_num": page, "text": text[:max_chars]})
        if len(pages) >= max_pages:
            break
    doc["pages"] = pages
    return doc


def delete_document(document_id: str) -> None:
    """Delete a document and its chunks (CASCADE), and drop it from any
    conversation that referenced it - otherwise that chat searches a dead id
    and answers every question with a refusal."""
    supabase = get_user_supabase()
    stale = (
        supabase.table("conversations")
        .select("id,document_ids")
        .contains("document_ids", [document_id])
        .execute()
    ).data or []
    for conv in stale:
        remaining = [d for d in (conv.get("document_ids") or []) if d != document_id]
        supabase.table("conversations").update(
            {"document_ids": remaining}
        ).eq("id", conv["id"]).execute()
    supabase.table("documents").delete().eq("id", document_id).execute()


def delete_messages(conversation_id: str) -> None:
    """Remove every message in a conversation (keeps the conversation/doc)."""
    supabase = get_user_supabase()
    supabase.table("messages").delete().eq("conversation_id", conversation_id).execute()


# ──────────────────────────────────────────────
# Chunks
# ──────────────────────────────────────────────


# The deployed chunks.embedding column is NOT NULL. Documents whose embedding
# step failed (status != 'ready') store this fixed unit vector and are excluded
# from vector search; keyword search still retrieves them.
_PLACEHOLDER_EMBEDDING = [0.0] * 767 + [1.0]


def store_chunks(chunks: list[dict], document_id: str) -> None:
    """
    Bulk insert chunks, with embeddings when available.

    Args:
        chunks: List of chunk dicts with 'content', 'parent_content',
                'page_num', 'chunk_index', and an optional 'embedding' key.
                Missing embeddings store a placeholder and rely on keyword search.
        document_id: UUID of the parent document.
    """
    supabase = get_user_supabase()
    records = []
    for chunk in chunks:
        embedding = chunk.get("embedding")
        records.append(
            {
                "document_id": document_id,
                "content": chunk["content"],
                "parent_content": chunk.get("parent_content"),
                "page_num": chunk["page_num"],
                "chunk_index": chunk["chunk_index"],
                "embedding": embedding if embedding is not None else _PLACEHOLDER_EMBEDDING,
            }
        )
    batch_size = 20
    for i in range(0, len(records), batch_size):
        batch = records[i:i + batch_size]
        supabase.table("chunks").insert(batch).execute()


# ──────────────────────────────────────────────
# Conversations
# ──────────────────────────────────────────────


def create_conversation(user_id: str, title: str, document_ids: list[str]) -> dict:
    """Create a conversation owned by *user_id*."""
    supabase = get_user_supabase()
    result = (
        supabase.table("conversations")
        .insert(
            {
                "user_id": user_id,
                "title": title,
                "document_ids": document_ids,
            }
        )
        .execute()
    )
    return cast(dict, result.data[0])


def get_conversations(user_id: str) -> List[dict]:
    """List the calling user's conversations, newest first."""
    supabase = get_user_supabase()
    result = (
        supabase.table("conversations")
        .select("*")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .execute()
    )
    rows = cast(List[dict], result.data)
    ids = [str(row["id"]) for row in rows if row.get("id")]
    latest: dict[str, str] = {}
    if ids:
        try:
            activity = (
                supabase.table("messages")
                .select("conversation_id,created_at")
                .in_("conversation_id", ids)
                .order("created_at", desc=True)
                .execute()
            )
            for msg in cast(List[dict], activity.data or []):
                cid = msg.get("conversation_id")
                ts = msg.get("created_at")
                if cid and ts and str(cid) not in latest:
                    latest[str(cid)] = str(ts)
        except Exception as exc:
            logger.warning("Could not load conversation activity: %s", exc)
    for row in rows:
        if isinstance(row.get("title"), str):
            row["title"] = _clean_title(row["title"])
        row["last_activity_at"] = (
            latest.get(str(row.get("id"))) or row.get("created_at")
        )
    return rows


def get_conversation(user_id: str, conversation_id: str) -> Optional[dict]:
    """Fetch a single conversation if it belongs to the user."""
    supabase = get_user_supabase()
    result = (
        supabase.table("conversations")
        .select("*")
        .eq("user_id", user_id)
        .eq("id", conversation_id)
        .execute()
    )
    if not result.data:
        return None
    row = dict(cast(dict, result.data[0]))
    if isinstance(row.get("title"), str):
        row["title"] = _clean_title(row["title"])
    return row


def delete_conversation(conversation_id: str) -> None:
    """Delete a conversation and its messages/chunks (CASCADE). RLS scopes."""
    supabase = get_user_supabase()
    supabase.table("conversations").delete().eq("id", conversation_id).execute()


def rename_conversation(conversation_id: str, title: str) -> None:
    """Rename a conversation (owner only, via RLS)."""
    supabase = get_user_supabase()
    supabase.table("conversations").update({"title": title}).eq(
        "id", conversation_id
    ).execute()


def attach_document(conversation_id: str, document_id: str) -> None:
    """Bind an uploaded document to an existing conversation (forever)."""
    supabase = get_user_supabase()
    row = (
        supabase.table("conversations")
        .select("document_ids")
        .eq("id", conversation_id)
        .limit(1)
        .execute()
    ).data or []
    if not row:
        return
    doc_ids = list(row[0].get("document_ids") or [])
    if document_id not in doc_ids:
        doc_ids.append(document_id)
        supabase.table("conversations").update(
            {"document_ids": doc_ids}
        ).eq("id", conversation_id).execute()


# ──────────────────────────────────────────────
# Messages
# ──────────────────────────────────────────────


def save_message(
    conversation_id: str,
    role: str,
    content: str,
    sources: Optional[list] = None,
    *,
    message_id: Optional[str] = None,
    error: Optional[str] = None,
    status: Optional[str] = None,
    followups: Optional[list] = None,
) -> dict:
    """Persist a message. RLS scopes the conversation to its owner.

    Errored/stopped turns store their turn state and follow-up questions in a
    small envelope inside the existing ``sources`` jsonb (no schema migration
    needed); normal turns with sources keep storing a plain JSON array so
    citations work unchanged.
    """
    supabase = get_user_supabase()
    record: dict[str, object] = {
        "conversation_id": conversation_id,
        "role": role,
        "content": content,
    }
    if message_id:
        record["id"] = message_id
    if error is not None or status is not None:
        envelope: dict[str, object] = {
            "_turn": {"status": status or "error", "error": error}
        }
        if sources:
            envelope["sources"] = sources
        if followups:
            envelope["_followups"] = followups
        record["sources"] = envelope
    elif followups:
        envelope = {}
        if sources:
            envelope["sources"] = sources
        envelope["_followups"] = followups
        record["sources"] = envelope
    elif sources:
        record["sources"] = sources
    result = supabase.table("messages").insert(record).execute()
    return cast(dict, result.data[0])


def _decode_message(row: dict) -> dict:
    """Unpack a stored turn-state / follow-up envelope into flat fields."""
    sources = row.get("sources")
    if isinstance(sources, dict) and (
        "_turn" in sources or "_followups" in sources
    ):
        meta = sources.get("_turn") or {}
        decoded = dict(row)
        decoded["sources"] = sources.get("sources") or None
        decoded["followups"] = sources.get("_followups") or None
        if "_turn" in sources:
            decoded["status"] = meta.get("status")
            decoded["error"] = meta.get("error")
        return decoded
    return row


def get_history(conversation_id: str, limit: int = 6) -> List[dict]:
    """
    Return the last *limit* messages (chronological) for context-window recall.
    """
    supabase = get_user_supabase()
    result = (
        supabase.table("messages")
        .select("role, content")
        .eq("conversation_id", conversation_id)
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )
    return list(reversed(cast(List[dict], result.data)))


def get_messages(conversation_id: str) -> List[dict]:
    """Return every message in a conversation, oldest first (for restore)."""
    supabase = get_user_supabase()
    result = (
        supabase.table("messages")
        .select("id, role, content, sources, created_at")
        .eq("conversation_id", conversation_id)
        .order("created_at", desc=False)
        .execute()
    )
    return [_decode_message(m) for m in cast(List[dict], result.data)]


def get_message(conversation_id: str, message_id: str) -> Optional[dict]:
    """Return one message belonging to the conversation, or None."""
    supabase = get_user_supabase()
    result = (
        supabase.table("messages")
        .select("id, role, content, created_at")
        .eq("conversation_id", conversation_id)
        .eq("id", message_id)
        .limit(1)
        .execute()
    )
    rows = result.data or []
    return cast(Optional[dict], rows[0] if rows else None)


def delete_messages_from(conversation_id: str, message_id: str) -> bool:
    """Delete *message_id* and every message created after it."""
    supabase = get_user_supabase()
    rows = (
        supabase.table("messages")
        .select("id")
        .eq("conversation_id", conversation_id)
        .order("created_at", desc=False)
        .execute()
    ).data or []
    ids = [r["id"] for r in rows]
    if message_id not in ids:
        return False
    doomed = ids[ids.index(message_id):]
    supabase.table("messages").delete().in_("id", doomed).execute()
    return True


# ──────────────────────────────────────────────
# Profiles (BYOK)
# ──────────────────────────────────────────────


def upsert_profile(user_id: str, email: str, name: Optional[str] = None) -> None:
    """Ensure a profile row exists for the authenticated user.

    Uses the service-role client on purpose: the ``profiles`` table has RLS
    enabled with only SELECT/UPDATE policies (no INSERT), so a user-scoped
    insert is blocked. It is also called during login before any Chainlit
    session exists, so no user JWT is available yet.
    """
    supabase = get_admin_supabase()
    row = {"id": user_id, "email": email}
    if name is not None:
        row["name"] = name
    supabase.table("profiles").upsert(row).execute()


def get_profile(user_id: str) -> Optional[dict]:
    """Fetch the user's profile (may contain a BYOK key + display name)."""
    supabase = get_user_supabase()
    result = (
        supabase.table("profiles").select("*").eq("id", user_id).execute()
    )
    return cast(dict, result.data[0]) if result.data else None


def update_profile(
    user_id: str,
    custom_gemini_key: Optional[str] = None,
    name: Optional[str] = None,
) -> None:
    """Store or clear the user's BYOK Gemini key and/or display name."""
    supabase = get_user_supabase()
    update: dict = {}
    if custom_gemini_key is not None:
        update["custom_gemini_key"] = custom_gemini_key
    if name is not None:
        update["name"] = name
    if update:
        supabase.table("profiles").update(update).eq("id", user_id).execute()
