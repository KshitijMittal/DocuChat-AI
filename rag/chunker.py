"""
Parent-child document chunking for RAG.

Strategy
--------
- Parents (512 tokens, 30 overlap): the context unit sent to the LLM.
  Large enough for the model to understand, not so large that retrieval becomes fuzzy.
- Children (256 tokens, 30 overlap): the retrieval unit that gets embedded and searched.
  Small enough for precise semantic matching.
- Together they solve the precision-vs-context trade-off:
  small chunks for high-relevance retrieval, wrapped in parent content for LLM context.

Constants
---------
PARENT_SIZE : int  — Maximum tokens per parent chunk (default 512).
CHILD_SIZE  : int  — Maximum tokens per child chunk  (default 256).
OVERLAP     : int  — Token overlap between adjacent chunks (default 30).
"""

from __future__ import annotations

import logging
from typing import Dict, List

import tiktoken
from langchain_text_splitters import RecursiveCharacterTextSplitter

logger = logging.getLogger(__name__)

# ──────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────

PARENT_SIZE = 512
CHILD_SIZE = 256
OVERLAP = 30

_PAGE_MARKER = "--- PAGE "
_ENCODING = "cl100k_base"  # tiktoken encoding used by Gemini models

# Separators ordered by preference — the splitter tries them top-to-bottom
# so it preserves paragraphs, then sentences, then words.
_SEPARATORS = ["\n\n", "\n", ". ", " ", ""]


# ──────────────────────────────────────────────
# Public API
# ──────────────────────────────────────────────

def chunk_document(
    full_text: str,
    page_map: Dict[int, str] | None = None,
) -> List[Dict]:
    """
    Split a document's full text into a list of parent-child chunk pairs.

    Parameters
    ----------
    full_text : str
        Complete text extracted from the PDF, **including** ``--- PAGE N ---``
        markers injected during extraction so that the helper can map chunks
        back to their original page.
    page_map : dict[int, str] | None
        Optional mapping ``{page_number: page_text}``.  Currently reserved
        for future cross-validation — page resolution uses ``--- PAGE N ---``
        markers embedded in *full_text*.  Pass an empty dict or ``None``.

    Returns
    -------
    list[dict]
        Each dict has the keys::

            {
                "content":        str,   # child-chunk text (~256 tokens)
                "parent_content": str,   # parent-chunk text (~512 tokens)
                "page_num":       int,   # 1-indexed page number
                "chunk_index":    int,   # sequential index across the document
                "doc_id":         None,  # placeholder – set by caller later
            }

    Raises
    ------
    ValueError
        If *full_text* is empty or contains only whitespace.
    """
    _text = full_text.strip()
    if not _text:
        raise ValueError("Cannot chunk an empty document.")

    if page_map is None:
        page_map = {}

    encoder = tiktoken.get_encoding(_ENCODING)

    parent_splitter = RecursiveCharacterTextSplitter(
        chunk_size=PARENT_SIZE,
        chunk_overlap=OVERLAP,
        length_function=lambda t: len(encoder.encode(t)),
        separators=_SEPARATORS,
    )

    child_splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHILD_SIZE,
        chunk_overlap=OVERLAP,
        length_function=lambda t: len(encoder.encode(t)),
        separators=_SEPARATORS,
    )

    parents = parent_splitter.split_text(_text)
    if not parents:
        logger.warning("Parent splitter produced zero chunks — returning empty list.")
        return []

    result: List[Dict] = []
    chunk_index = 0
    # Track character position in the original text so we can locate pages
    char_cursor = 0

    for parent in parents:
        children = child_splitter.split_text(parent)
        if not children:
            # Edge case: a parent smaller than CHILD_SIZE yields itself
            children = [parent]

        for child in children:
            page_num = _resolve_page(child, _text, page_map, char_cursor)
            # Advance cursor past this child's approximate location
            next_pos = _text.find(child[:50], char_cursor)
            char_cursor = next_pos if next_pos != -1 else char_cursor

            result.append({
                "content": child,
                "parent_content": parent,
                "page_num": page_num,
                "chunk_index": chunk_index,
                "doc_id": None,  # filled in by caller
            })
            chunk_index += 1

    logger.info(
        "Chunked document into %d parent(s) → %d child chunk(s).",
        len(parents),
        len(result),
    )
    return result


def estimate_chunk_count(full_text: str) -> int:
    """
    Estimate how many child chunks a document will produce **without** actually
    splitting.  Useful for progress reporting.

    Parameters
    ----------
    full_text : str
        The raw document text.

    Returns
    -------
    int
        Approximate number of child chunks.
    """
    encoder = tiktoken.get_encoding(_ENCODING)
    tokens = encoder.encode(full_text)
    parent_count = max(1, (len(tokens) + PARENT_SIZE - 1) // PARENT_SIZE)
    # Rough estimate: each parent produces ~PARENT_SIZE / CHILD_SIZE children
    return parent_count * max(1, PARENT_SIZE // CHILD_SIZE)


# ──────────────────────────────────────────────
# Internal helpers
# ──────────────────────────────────────────────

def _resolve_page(
    chunk: str,
    full_text: str,
    page_map: Dict[int, str],
    start_pos: int,
) -> int:
    """
    Determine which page a chunk belongs to by locating its position in the
    full text and reading the page number from the nearest preceding
    ``--- PAGE N ---`` marker.  Falls back to page 1 when the chunk cannot
    be located.
    """
    pos = full_text.find(chunk[:100], start_pos)
    if pos == -1:
        pos = full_text.find(chunk[:50])
    if pos == -1:
        first_word = chunk.split(maxsplit=1)[0] if chunk else ""
        if first_word:
            pos = full_text.find(first_word)
    if pos == -1:
        logger.debug("Could not locate chunk in full text — defaulting to page 1.")
        return 1

    # Find the last "--- PAGE " marker before the chunk
    text_before = full_text[:pos]
    last_marker_pos = text_before.rfind(_PAGE_MARKER)
    if last_marker_pos == -1:
        return 1  # No marker found → page 1

    # Extract the page number from the marker: "--- PAGE N ---"
    after_marker = text_before[last_marker_pos + len(_PAGE_MARKER):]
    page_str = after_marker.split(" ")[0].split("\n")[0].split("-")[0].strip()
    try:
        return int(page_str)
    except (ValueError, TypeError):
        logger.debug(
            "Could not parse page number from %r — defaulting to page 1.",
            page_str,
        )
        return 1
