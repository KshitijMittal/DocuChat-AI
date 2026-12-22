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

from typing import List, Optional, cast

from db.database import get_admin_supabase, get_user_supabase


# ──────────────────────────────────────────────
# Documents
# ──────────────────────────────────────────────


def create_document(
    user_id: str,
    filename: str,
    total_pages: int,
    total_chunks: int,
    storage_path: Optional[str] = None,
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
                "status": "ready",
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
        .select("id,storage_path")
        .eq("id", document_id)
        .limit(1)
        .execute()
    )
    rows = result.data or []
    return cast(Optional[dict], rows[0] if rows else None)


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


def store_chunks(chunks: list[dict], document_id: str) -> None:
    """
    Bulk insert chunks with embeddings.

    Args:
        chunks: List of chunk dicts with 'content', 'parent_content',
                'page_num', 'chunk_index', 'embedding' keys.
        document_id: UUID of the parent document.
    """
    supabase = get_user_supabase()
    records = []
    for chunk in chunks:
        if "embedding" not in chunk:
            raise ValueError(
                f"Chunk at index {chunk.get('chunk_index', '?')} is missing "
                "'embedding' key. All chunks must be embedded before storing."
            )
        records.append(
            {
                "document_id": document_id,
                "content": chunk["content"],
                "parent_content": chunk.get("parent_content"),
                "page_num": chunk["page_num"],
                "chunk_index": chunk["chunk_index"],
                "embedding": chunk["embedding"],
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
    return cast(List[dict], result.data)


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
    return cast(dict, result.data[0]) if result.data else None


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


# ──────────────────────────────────────────────
# Messages
# ──────────────────────────────────────────────


def save_message(
    conversation_id: str,
    role: str,
    content: str,
    sources: Optional[list] = None,
) -> dict:
    """Persist a message. RLS scopes the conversation to its owner."""
    supabase = get_user_supabase()
    record: dict[str, object] = {
        "conversation_id": conversation_id,
        "role": role,
        "content": content,
    }
    if sources:
        record["sources"] = sources
    result = supabase.table("messages").insert(record).execute()
    return cast(dict, result.data[0])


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
        .select("role, content, sources")
        .eq("conversation_id", conversation_id)
        .order("created_at", desc=False)
        .execute()
    )
    return cast(List[dict], result.data)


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
