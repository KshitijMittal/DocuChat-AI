"""
Gemini embedding wrapper using the ``google.genai`` SDK (v2).

Features
--------
- Uses ``gemini-embedding-001`` with ``output_dimensionality=768``.
- Processes chunks in batches (default 20) to reduce request/rate-limit overhead.
- Inserts a 500 ms delay between batches to avoid RPM bursts.
- Exponential back-off via ``tenacity`` on transient failures (429, 5xx).
- Returns lists of 768‑dimensional float vectors.

Usage
-----
.. code:: python

    embedder = GeminiEmbedder(api_key="…")
    chunks = embedder.embed_chunks(raw_chunks)
    # Each chunk now has a "embedding" key with a list[float] of length 768.
"""

from __future__ import annotations

import hashlib
import logging
import os
import threading
import time
from typing import Dict, List

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from tenacity import (
    retry,
    retry_if_exception,
    stop_after_attempt,
)

from rag.generator import _is_quota_error, _quota_details

logger = logging.getLogger(__name__)

# ──────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────

BATCH_SIZE = int(os.environ.get("GEMINI_EMBED_BATCH_SIZE", "20"))
DELAY_BETWEEN_BATCHES = 0.5   # Seconds between batches (up to 20 chunks each)
EMBEDDING_MODEL = "gemini-embedding-001"
OUTPUT_DIMENSIONS = 768

# Gemini's free tier counts every input text in a batch against the embedding
# per-minute quota (a 20-chunk batch costs 20 of the 100/min allowance). Pace
# below that limit so large PDFs upload without hitting 429s.
EMBED_REQUESTS_PER_MINUTE = max(
    1.0, float(os.environ.get("GEMINI_EMBED_REQUESTS_PER_MINUTE", "90"))
)


class _EmbeddingPacer:
    """Per-API-key token bucket throttling embedding input texts."""

    def __init__(self, rate_per_minute: float, capacity: float) -> None:
        self._rate = rate_per_minute / 60.0
        self._capacity = capacity
        self._lock = threading.Lock()
        self._buckets: dict[bytes, tuple[float, float]] = {}

    def _tokens(self, key: bytes, now: float) -> float:
        tokens, last = self._buckets.get(key, (self._capacity, now))
        return min(self._capacity, tokens + (now - last) * self._rate)

    def acquire(self, key: bytes, cost: int) -> None:
        while True:
            with self._lock:
                now = time.monotonic()
                tokens = self._tokens(key, now)
                if tokens >= cost:
                    self._buckets[key] = (tokens - cost, now)
                    return
                self._buckets[key] = (tokens, now)
                wait = (cost - tokens) / self._rate
            time.sleep(wait)

    def penalize(self, key: bytes) -> None:
        """Start refilling from zero after a provider-side quota rejection."""
        with self._lock:
            self._buckets[key] = (0.0, time.monotonic())


_embed_pacer = _EmbeddingPacer(
    EMBED_REQUESTS_PER_MINUTE, max(EMBED_REQUESTS_PER_MINUTE, BATCH_SIZE)
)


def _is_transient(exc: BaseException) -> bool:
    """Only rate limits and server/network faults are worth retrying.

    A 4xx means the request itself is wrong (bad key, unknown model, oversized
    input) and would fail identically on every attempt. A daily quota 429 is
    also permanent for the day, so it fails fast.
    """
    if isinstance(exc, genai_errors.ServerError):
        return True
    if isinstance(exc, genai_errors.ClientError):
        if exc.code != 429:
            return False
        try:
            return not _quota_details(exc)[1]
        except Exception:
            return True
    return isinstance(exc, (ConnectionError, TimeoutError))


def _wait_seconds(retry_state: object) -> float:
    """Honor Gemini's retryDelay so a per-minute window can actually reset."""
    outcome = getattr(retry_state, "outcome", None)
    exc = outcome.exception() if outcome is not None else None
    delay = None
    if exc is not None:
        try:
            delay = _quota_details(exc)[0]
        except Exception:
            delay = None
    if delay is None:
        attempt = getattr(retry_state, "attempt_number", 1)
        delay = float(2 ** max(0, attempt - 1))
    return min(max(float(delay), 1.0), 65.0)


# Tenacity: up to 3 attempts; wait for Gemini's retryDelay (capped at 65 s)
# on a per-minute 429 instead of giving up after a few seconds.
_RETRY_ARGS = {
    "stop": stop_after_attempt(3),
    "wait": _wait_seconds,
    "retry": retry_if_exception(_is_transient),
    # Re-raise the API error itself; tenacity's RetryError hides the message
    # the UI needs in order to show it.
    "reraise": True,
}


# ──────────────────────────────────────────────
# Embedder class
# ──────────────────────────────────────────────

class GeminiEmbedder:
    """
    Creates Gemini embeddings for text chunks in batches.

    Parameters
    ----------
    api_key : str
        Google Gemini API key.
    """

    def __init__(self, api_key: str, user_id: str | None = None) -> None:
        self._client = genai.Client(api_key=api_key)
        self._model = EMBEDDING_MODEL
        self._batch_size = BATCH_SIZE
        self._delay = DELAY_BETWEEN_BATCHES
        self._user_id = user_id
        self._pace_key = hashlib.sha256(api_key.encode("utf-8")).digest()

    # ── Public API ──────────────────────────────

    def embed_chunks(self, chunks: List[Dict]) -> List[Dict]:
        """
        Embed all chunks and attach an ``"embedding"`` key to each.

        Parameters
        ----------
        chunks : list[dict]
            Each dict **must** have a ``"content"`` key with the text to embed.

        Returns
        -------
        list[dict]
            The same list with a ``list[float]`` of length 768 added to each
            item under the ``"embedding"`` key.

        Raises
        ------
        ValueError
            If any chunk is missing the ``"content"`` key.
        RuntimeError
            If the embedding count returned by the API does not match the
            batch size (defensive check against API drift).
        """
        if not chunks:
            logger.info("embed_chunks called with empty list — returning early.")
            return chunks

        texts = []
        for idx, c in enumerate(chunks):
            content = c.get("content")
            if not content:
                raise ValueError(
                    f"Chunk at index {idx} is missing a non-empty 'content' key. "
                    f"Got: {c!r}"
                )
            texts.append(content)

        all_embeddings: List[List[float]] = []

        for batch_start in range(0, len(texts), self._batch_size):
            batch = texts[batch_start:batch_start + self._batch_size]
            batch_embeddings = self._embed(batch)

            if len(batch_embeddings) != len(batch):
                raise RuntimeError(
                    f"Expected {len(batch)} embeddings but API returned "
                    f"{len(batch_embeddings)}. Aborting to prevent data corruption."
                )

            all_embeddings.extend(batch_embeddings)

            # Throttle: avoid hitting per-minute rate caps
            next_batch_start = batch_start + self._batch_size
            if next_batch_start < len(texts):
                time.sleep(self._delay)

        # Attach embeddings back onto the chunk dicts
        for chunk, emb in zip(chunks, all_embeddings):
            chunk["embedding"] = emb

        logger.info(
            "Embedded %d chunk(s) in %d batch(es).",
            len(chunks),
            (len(texts) + self._batch_size - 1) // self._batch_size,
        )
        return chunks

    # ── Internal helpers ────────────────────────

    def embed_query(self, query: str) -> List[float]:
        """Embed one search query."""
        return self._embed([query])[0]

    def _embed(self, texts: List[str]) -> List[List[float]]:
        return self._embed_batch(texts)

    @retry(**_RETRY_ARGS)  # type: ignore[call-overload]
    def _embed_batch(self, texts: List[str]) -> List[List[float]]:
        """
        Send a single batch of texts to the Gemini embedding API.

        Parameters
        ----------
        texts : list[str]
            Up to ``BATCH_SIZE`` texts.

        Returns
        -------
        list[list[float]]
            One 768‑dim vector per input text.
        """
        _embed_pacer.acquire(self._pace_key, len(texts))
        try:
            result = self._client.models.embed_content(
                model=self._model,
                contents=texts,
                config=types.EmbedContentConfig(output_dimensionality=OUTPUT_DIMENSIONS),
            )
        except Exception as exc:
            if _is_quota_error(exc):
                _embed_pacer.penalize(self._pace_key)
            raise
        embeddings = result.embeddings
        if embeddings is None:
            raise RuntimeError("Embedding API returned no embeddings.")

        vectors: List[List[float]] = []
        for embedding in embeddings:
            if embedding.values is None:
                raise RuntimeError("Embedding API returned empty values.")
            vectors.append(embedding.values)
        return vectors
