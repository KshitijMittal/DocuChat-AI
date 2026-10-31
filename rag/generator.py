"""
Streaming response generator using Google Gemini 3.6 Flash.

The generator builds a prompt from:
    - A system instruction (strict RAG — answer only from context).
    - Retrieved document chunks (with source attribution).
    - Recent conversation history (last 6 exchanges) for follow-up awareness.
    - The current user query.

It then calls ``gemini-3.6-flash`` with ``stream=True`` and yields tokens
as they arrive, enabling a real-time "typing" experience in the UI.
"""

from __future__ import annotations

import asyncio
import logging
import os
from typing import AsyncGenerator, Dict, List

from google import genai

logger = logging.getLogger(__name__)

# ──────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────

# Gemini chat model. Override with GEMINI_MODEL in the environment if needed
# (Google retires models periodically — e.g. gemini-2.0-flash was removed; the
# API recommended gemini-3.6-flash). The `gemini-flash-latest` alias also works.
MODEL_NAME = os.environ.get("GEMINI_MODEL", "gemini-3.6-flash")
HISTORY_WINDOW = 6  # last N messages used for follow-up awareness

_MAX_RETRIES = 5
_BASE_DELAY_S = 1.0
_MAX_DELAY_S = 10.0

# Persona voice instructions (UI/UX brief).
_PERSONA_INSTRUCTIONS = {
    "Formal": "Use a formal, precise, and professional tone.",
    "Friendly": "Use a warm, friendly, and conversational tone.",
    "Minimalist": "Use a terse, minimalist tone — short sentences, no filler.",
}

# Reasoning strictness (App Flow: Strict vs Creative).
_REASONING_INSTRUCTIONS = {
    "Strict": (
        "Answer STRICTLY from the provided context. Do not add any information "
        "that is not explicitly present. If the context is insufficient, say so."
    ),
    "Balanced": (
        "Answer primarily from the provided context, but you may add light "
        "general framing only when clearly helpful. Prefer the context."
    ),
    "Creative": (
        "You may reason beyond the literal context and offer interpretations or "
        "connections, while still grounding claims in the cited sources where "
        "possible."
    ),
}


def build_system_prompt(persona: str, reasoning: str) -> str:
    """Assemble the system instruction from persona + reasoning settings."""
    persona = persona if persona in _PERSONA_INSTRUCTIONS else "Formal"
    reasoning = reasoning if reasoning in _REASONING_INSTRUCTIONS else "Strict"
    return (
        "You are a helpful research assistant. Your task is to answer questions "
        "based on the provided context.\n\n"
        "Rules:\n"
        "1. Answer using the context provided below. Do not invent facts.\n"
        '2. If the context does not contain enough information to answer, say: '
        '"I could not find enough information to answer that question based on '
        'the provided documents."\n'
        "3. Cite specific parts of the context when answering, using inline "
        "footnotes [1], [2], etc., matching the source numbers.\n"
        "4. If the question references previous conversation context, use both "
        "the history and the new context.\n"
        "5. Be concise but thorough. Use bullet points for lists where "
        "appropriate.\n\n"
        f"Persona: {_PERSONA_INSTRUCTIONS[persona]}\n"
        f"Reasoning: {_REASONING_INSTRUCTIONS[reasoning]}"
    )


# ──────────────────────────────────────────────
# Generator class
# ──────────────────────────────────────────────

class GeminiGenerator:
    """
    Streams response tokens from Gemini 3.6 Flash, grounded in the
    provided document chunks and conversation history.

    Parameters
    ----------
    api_key : str
        Google Gemini API key.
    """

    def __init__(self, api_key: str) -> None:
        self._client = genai.Client(api_key=api_key)
        self._model = MODEL_NAME

    async def stream(
        self,
        query: str,
        chunks: List[Dict],
        history: List[Dict] | None = None,
        persona: str = "Formal",
        reasoning: str = "Strict",
    ) -> AsyncGenerator[str, None]:
        """
        Stream a Gemini response token-by-token with automatic retry on
        transient errors (rate limits, network hiccups, etc.).

        The retry loop wraps the **entire** API call + iteration so that
        even exceptions raised mid-stream are caught and re-attempted.

        Parameters
        ----------
        query : str
            The user's current question.  Must be non-empty.
        chunks : list[dict]
            Retrieved chunks from ``HybridRetriever.hybrid_search``.
            Each dict should contain at least ``"filename"``, ``"page_num"``,
            ``"parent_content"`` (or ``"content"``), and ``"hybrid_score"``.
        history : list[dict] | None
            Previous messages in chronological order, each with ``"role"``
            (``"user"`` | ``"assistant"``) and ``"content"`` keys.

        Yields
        ------
        str
            Text tokens as they arrive from the API.

        Raises
        ------
        ValueError
            If *query* is empty.
        RuntimeError
            If the API call fails after all retries.
        """
        query = query.strip()
        if not query:
            raise ValueError("Query must be a non-empty string.")

        prompt = self._build_prompt(query, chunks, history or [],
                                    persona, reasoning)
        tokens = self._stream_with_retry(prompt)
        async for token in tokens:
            yield token

    def _build_prompt(
        self,
        query: str,
        chunks: List[Dict],
        history: List[Dict],
        persona: str = "Formal",
        reasoning: str = "Strict",
    ) -> str:
        """Assemble the full prompt from context, history, and query."""
        system_prompt = build_system_prompt(persona, reasoning)
        context_parts = []
        for i, chunk in enumerate(chunks, start=1):
            filename = chunk.get("filename", "unknown")
            page_num = chunk.get("page_num", "?")
            score = chunk.get("hybrid_score", 0.0)
            body = chunk.get("parent_content") or chunk.get("content", "")
            context_parts.append(
                f"[{i}] (from {filename}, Page {page_num}, "
                f"Relevance: {score:.2f})\n{body}"
            )
        context_block = (
            "\n\n---\n\n".join(context_parts)
            if context_parts
            else "No relevant context was found in the documents."
        )

        recent = history[-HISTORY_WINDOW:] if history else []
        history_lines = []
        for msg in recent:
            role = "User" if msg.get("role") == "user" else "Assistant"
            history_lines.append(f"{role}: {msg.get('content', '')}")
        history_block = (
            "\n".join(history_lines)
            if history_lines
            else "(No previous conversation context.)"
        )

        return (
            f"{system_prompt}\n\n=== CONTEXT ===\n{context_block}\n\n"
            f"=== CONVERSATION HISTORY ===\n{history_block}\n\n"
            f"=== QUESTION ===\n{query}\n\n=== ANSWER ===\n"
        )

    async def _stream_with_retry(self, prompt: str) -> AsyncGenerator[str, None]:
        """
        Call ``generate_content_stream`` and yield text tokens, retrying
        the **entire** streaming call on failure.

        tenacity's ``@retry`` doesn't work on async generators because the
        exception is raised inside the generator body (during ``for chunk
        in response:``), not at call time.  This manual loop wraps the
        full API call + iteration, so transient errors like 429 rate limits
        trigger a fresh stream from scratch.
        """
        last_error = None
        for attempt in range(_MAX_RETRIES):
            try:
                response = self._client.models.generate_content_stream(
                    model=self._model,
                    contents=prompt,
                )
                for chunk in response:
                    if chunk.text:
                        yield chunk.text
                return
            except Exception as exc:
                last_error = exc
                if attempt < _MAX_RETRIES - 1:
                    delay = min(_BASE_DELAY_S * 2**attempt, _MAX_DELAY_S)
                    logger.warning(
                        "Gemini API error (attempt %d/%d), retrying in %.1fs: %s",
                        attempt + 1,
                        _MAX_RETRIES,
                        delay,
                        exc,
                    )
                    await asyncio.sleep(delay)
        raise RuntimeError(
            f"Gemini API failed after {_MAX_RETRIES} attempts: {last_error}"
        ) from last_error
