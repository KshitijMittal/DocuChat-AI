"""
Gemini embedding wrapper using the ``google.genai`` SDK (v2).

Features
--------
- Uses ``gemini-embedding-001`` with ``output_dimensionality=768``.
- Processes chunks in small batches (default 5) to stay within free-tier
  rate limits.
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

import logging
import time
from typing import Dict, List

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from tenacity import (
    retry,
    retry_if_exception,
    stop_after_attempt,
    wait_exponential,
)

logger = logging.getLogger(__name__)

# ──────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────

BATCH_SIZE = 5                # Chunks per API call
DELAY_BETWEEN_BATCHES = 0.5   # Seconds (rate-limit avoidance)
EMBEDDING_MODEL = "gemini-embedding-001"
OUTPUT_DIMENSIONS = 768


def _is_transient(exc: BaseException) -> bool:
    """Only rate limits and server/network faults are worth retrying.

    A 4xx means the request itself is wrong (bad key, unknown model, oversized
    input) and would fail identically on every attempt.
    """
    if isinstance(exc, genai_errors.ServerError):
        return True
    if isinstance(exc, genai_errors.ClientError):
        return exc.code == 429
    return isinstance(exc, (ConnectionError, TimeoutError))


# Tenacity: up to 6 attempts, 2 s → 4 s → 8 s → 16 s → 32 s back-off.
# Long enough for a per-minute quota window to reset, which is what a big PDF
# hits when it embeds dozens of batches in a row.
_RETRY_ARGS = {
    "stop": stop_after_attempt(6),
    "wait": wait_exponential(multiplier=2, min=2, max=60),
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

    def __init__(self, api_key: str) -> None:
        self._client = genai.Client(api_key=api_key)
        self._model = EMBEDDING_MODEL
        self._batch_size = BATCH_SIZE
        self._delay = DELAY_BETWEEN_BATCHES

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
            batch_embeddings = self._embed_batch(batch)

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
        result = self._client.models.embed_content(
            model=self._model,
            contents=texts,
            config=types.EmbedContentConfig(output_dimensionality=OUTPUT_DIMENSIONS),
        )
        embeddings = result.embeddings
        if embeddings is None:
            raise RuntimeError("Embedding API returned no embeddings.")

        vectors: List[List[float]] = []
        for embedding in embeddings:
            if embedding.values is None:
                raise RuntimeError("Embedding API returned empty values.")
            vectors.append(embedding.values)
        return vectors
