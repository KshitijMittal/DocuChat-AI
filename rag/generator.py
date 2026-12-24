"""
Streaming response generator using Google Gemini.

The generator builds a prompt from:
    - A system instruction (strict RAG — answer only from context).
    - Retrieved document chunks (with source attribution).
    - Recent conversation history (last 6 exchanges) for follow-up awareness.
    - The current user query.

It then calls ``gemini-3.5-flash-lite`` with ``stream=True`` and yields tokens
as they arrive, enabling a real-time "typing" experience in the UI.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from typing import Any, AsyncGenerator, Dict, List

import httpx
import tiktoken
from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from api.services.usage import usage_tracker

logger = logging.getLogger(__name__)

# ──────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────

# Gemini chat model. Override with GEMINI_MODEL in the environment if needed.
# gemini-3.6-flash's free tier only allows ~20 requests/day and was exhausting
# after a few test turns; flash-lite has a much larger free daily allowance
# and lower latency, which is plenty for extract-and-cite RAG answers.
MODEL_NAME = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
HISTORY_WINDOW = 6  # last N messages used for follow-up awareness

_MAX_RETRIES = int(os.environ.get("GEMINI_MAX_ATTEMPTS", "3"))
_BASE_DELAY_S = float(os.environ.get("GEMINI_RETRY_BASE_S", "1.0"))
_MAX_DELAY_S = 10.0
_STREAM_TIMEOUT_S = float(os.environ.get("GEMINI_TIMEOUT_S", "30"))
_AUX_TIMEOUT_S = float(os.environ.get("GEMINI_AUX_TIMEOUT_S", "10"))

_DOCUMENT_TERMS = re.compile(
    r"\b(document|documents|pdf|pdfs|file|files|page|pages|chapter|report|"
    r"paper|paragraph|section|appendix|table|figure|author|summary)\b",
    re.IGNORECASE,
)
_SMALL_TALK: list[tuple[re.Pattern[str], str]] = [
    (
        re.compile(
            r"^(?:tell|say|share|make)\s+(?:me\s+)?(?:a|an|another|some)?\s*"
            r"joke.*$|^(?:a\s+)?joke[!.?]*$|^make\s+me\s+laugh[!.?]*$",
            re.IGNORECASE,
        ),
        "Here's one: Why did the PDF bring a bookmark to the party? "
        "It wanted to keep its place. Ask me anything about your documents!",
    ),
    (
        re.compile(
            r"^(?:hi|hello|hey|hiya|greetings|good\s+(?:morning|afternoon|"
            r"evening))(?:\s+there)?[!. ]*$",
            re.IGNORECASE,
        ),
        "Hi! I'm DocuChat. Ask me anything about the PDFs attached to this chat.",
    ),
    (
        re.compile(
            r"^(?:thanks|thank\s+you|thank\s+you\s+so\s+much|thx|cheers)"
            r"[!. ]*$",
            re.IGNORECASE,
        ),
        "You're welcome! Let me know if you want to dig into another page.",
    ),
    (
        re.compile(
            r"^(?:how\s+are\s+you|how's\s+it\s+going|what's\s+up|how\s+do\s+you\s+do)"
            r"[!.? ]*$",
            re.IGNORECASE,
        ),
        "Running smoothly, thanks! What would you like to look up in your documents?",
    ),
    (
        re.compile(
            r"^(?:who|what)\s+are\s+you|^which\s+model(?:\s+are\s+you)?[!.? ]*$|"
            r"^what\s+model(?:\s+are\s+you)?[!.? ]*$",
            re.IGNORECASE,
        ),
        "I'm DocuChat's document assistant. I answer questions using the PDFs "
        "attached to this chat, with page citations.",
    ),
    (
        re.compile(
            r"^(?:what\s+can\s+you\s+do|help|what\s+do\s+you\s+do|how\s+do\s+you\s+work)"
            r"[!.? ]*$",
            re.IGNORECASE,
        ),
        "Upload a PDF, then ask a question about it. I search only the documents "
        "attached to this chat and cite the pages I used.",
    ),
    (
        re.compile(
            r"^(?:bye|goodbye|see\s+you|see\s+ya|later|take\s+care)[!. ]*$",
            re.IGNORECASE,
        ),
        "Goodbye! Your chats stay here whenever you return.",
    ),
    (
        re.compile(
            r"^(?:what's|what\s+is)\s+the\s+weather|^weather(?:\s+today)?[!.? ]*$|"
            r"^(?:what(?:'s|\s+is)\s+the\s+)?(?:current\s+)?(?:time|date)"
            r"(?:\s+now)?[!.? ]*$",
            re.IGNORECASE,
        ),
        "I can't check live weather or time - I'm focused on the documents in "
        "this chat. Ask me something about your PDFs.",
    ),
]


def small_talk_reply(query: str) -> str | None:
    """Instant local reply for greetings/chit-chat so they never wait on RAG."""
    text = " ".join((query or "").strip().split())
    if not text or len(text) > 160 or _DOCUMENT_TERMS.search(text):
        return None
    for pattern, reply in _SMALL_TALK:
        if pattern.match(text):
            return reply
    return None


_GREETING_RE = re.compile(
    r"^\s*(?:hello|hi|hey|hiya|greetings|good\s+(?:morning|afternoon|evening))"
    r"(?:\s+(?:again|there|everyone|friend|folks))?"
    r"[\s\U0001F300-\U0001FAFF\u2600-\u27BF\uFE0F\u200D]*"
    r"[,!.?\u2026:;\-\u2013\u2014\U0001F300-\U0001FAFF\u2600-\u27BF\uFE0F\u200D]+"
    r"[\s\U0001F300-\U0001FAFF\u2600-\u27BF\uFE0F\u200D,!.?\u2026:;\-\u2013\u2014]*",
    re.IGNORECASE,
)
_GREETING_NOISE_RE = re.compile(
    r"^[\s,!.?\u2026:;\-\u2013\u2014\U0001F300-\U0001FAFF\u2600-\u27BF\uFE0F\u200D]+"
)
_GREETING_PREFIXES = tuple(
    base + tail
    for base in (
        "hello",
        "hi",
        "hey",
        "hiya",
        "greetings",
        "good morning",
        "good afternoon",
        "good evening",
    )
    for tail in ("", " again", " there", " everyone", " friend", " folks")
)


def _could_be_greeting(text: str) -> bool:
    low = text.lstrip().lower()
    return bool(low) and any(p.startswith(low) for p in _GREETING_PREFIXES)


def strip_leading_greeting(text: str) -> str:
    """Remove a leading greeting like 'Hello!' or 'Hi there,' from text."""
    match = _GREETING_RE.match(text or "")
    if not match:
        return text
    return _GREETING_NOISE_RE.sub("", text[match.end():], count=1)


class LeadingGreetingFilter:
    """Strip a leading greeting from a token stream without delaying answers.

    Holds only the first few tokens while they could still be a greeting, then
    emits the remaining text unchanged.
    """

    _MAX_HOLD = 48

    def __init__(self) -> None:
        self._buf = ""
        self._state = "start"  # start -> clean (greeting stripped) -> done

    def feed(self, text: str) -> str:
        if not text or self._state == "done":
            return text
        if self._state == "clean":
            text = _GREETING_NOISE_RE.sub("", text, count=1)
            if not text:
                return ""
            self._state = "done"
            return text
        self._buf += text
        match = _GREETING_RE.match(self._buf)
        if match:
            rest = _GREETING_NOISE_RE.sub(
                "", self._buf[match.end():], count=1
            )
            self._buf = ""
            if rest:
                self._state = "done"
                return rest
            self._state = "clean"
            return ""
        if len(self._buf) >= self._MAX_HOLD or not _could_be_greeting(self._buf):
            out = self._buf
            self._buf = ""
            self._state = "done"
            return out
        return ""

    def flush(self) -> str:
        if self._state != "start":
            self._buf = ""
            return ""
        match = _GREETING_RE.match(self._buf)
        out = self._buf[match.end():] if match else self._buf
        out = _GREETING_NOISE_RE.sub("", out, count=1)
        self._buf = ""
        self._state = "done"
        return out


def _usage_tokens(usage_metadata: Any) -> int:
    if usage_metadata is None:
        return 0
    total = getattr(usage_metadata, "total_token_count", None)
    if isinstance(total, (int, float)) and total > 0:
        return int(total)
    prompt = getattr(usage_metadata, "prompt_token_count", 0) or 0
    out = getattr(usage_metadata, "candidates_token_count", 0) or 0
    return int(prompt) + int(out)


def _estimate_tokens(*texts: str) -> int:
    joined = "\n".join(t for t in texts if t)
    if not joined:
        return 0
    try:
        return len(tiktoken.get_encoding("cl100k_base").encode(joined))
    except Exception:
        return max(1, len(joined) // 4)


def _question_key(text: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).split())


def _clean_questions(
    value: Any, limit: int = 3, asked: set[str] | None = None
) -> list[str]:
    """Normalise model/fallback questions, dedupe and drop repeats."""
    if isinstance(value, str):
        items: list = [value]
    elif isinstance(value, list):
        items = value
    elif isinstance(value, dict):
        items = value.get("followups") or value.get("questions") or []
    else:
        items = []
    out: list[str] = []
    seen = set(asked or ())
    for item in items:
        if isinstance(item, dict):
            item = item.get("question") or item.get("text") or ""
        if not isinstance(item, str):
            continue
        q = " ".join(item.strip().strip("\"'").split()).lstrip("-*• ").strip()
        if len(q) < 4 or len(q) > 180:
            continue
        q = q.rstrip(" .!?") + "?"
        key = _question_key(q)
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(q)
        if len(out) >= limit:
            break
    return out


def _parse_json_payload(text: str) -> Any:
    raw = (text or "").strip()
    raw = re.sub(r"^```(?:json)?\s*", "", raw, flags=re.IGNORECASE)
    raw = re.sub(r"\s*```$", "", raw)
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        pass
    for opener, closer in (("{", "}"), ("[", "]")):
        start, end = raw.find(opener), raw.rfind(closer)
        if start != -1 and end > start:
            try:
                return json.loads(raw[start:end + 1])
            except json.JSONDecodeError:
                continue
    return None


def fallback_followups(
    query: str,
    sources: list[dict] | None = None,
    history: list[dict] | None = None,
    filename: str | None = None,
) -> list[str]:
    """Grounded suggestions when the model cannot produce follow-ups."""
    asked = {
        _question_key(str(m.get("content", "")))
        for m in (history or [])
        if m.get("role") == "user"
    }
    asked.add(_question_key(query))
    candidates: list[str] = []
    if sources:
        top = sources[0] or {}
        fn = str(top.get("filename") or filename or "this document")
        page = top.get("page_num", "?")
        candidates = [
            f"What else does page {page} of {fn} say about this?",
            f"How does {fn} support this point elsewhere?",
            f"Which other pages of {fn} cover this topic?",
        ]
    elif filename:
        candidates = [
            f"What is the main argument in {filename}?",
            f"Which pages of {filename} cover its key findings?",
            f"What does {filename} say about its conclusions?",
        ]
    return _clean_questions(candidates, limit=3, asked=asked - {""})


def fallback_document_intro(
    filename: str, full_text: str, page_count: int
) -> tuple[str, list[str]]:
    """Plain description + starters when intro generation is unavailable."""
    plain = " ".join(re.sub(r"--- PAGE \d+ ---", " ", full_text or "").split())
    snippet = plain[:220].rstrip()
    if plain and len(plain) > len(snippet):
        cut = snippet.rsplit(" ", 1)[0]
        snippet = (cut if len(cut) > 80 else snippet) + "…"
    if snippet:
        description = (
            f'{filename} is a {page_count}-page document. It opens with: "{snippet}"'
        )
    else:
        description = f"{filename} is a {page_count}-page document ready for questions."
    followups = [
        f"What is the main argument in {filename}?",
        f"Which pages of {filename} cover its key findings?",
        f"What does {filename} say about its conclusions?",
    ]
    return description, followups


_THINKING_LEVELS = {
    "MINIMAL": types.ThinkingLevel.MINIMAL,
    "LOW": types.ThinkingLevel.LOW,
    "MEDIUM": types.ThinkingLevel.MEDIUM,
    "HIGH": types.ThinkingLevel.HIGH,
}


def _thinking_level(reasoning: str) -> types.ThinkingLevel:
    override = os.environ.get("GEMINI_THINKING_LEVEL", "").strip().upper()
    if override in _THINKING_LEVELS:
        return _THINKING_LEVELS[override]
    # Extract-and-cite answers need little deliberation; keeping thinking
    # minimal is the biggest single lever on time-to-first-token.
    return (
        types.ThinkingLevel.LOW
        if reasoning == "Creative"
        else types.ThinkingLevel.MINIMAL
    )


class GeminiQuotaError(RuntimeError):
    """Gemini rejected the call because this model's quota/rate limit is spent."""

    def __init__(
        self,
        message: str,
        retry_after_s: float | None = None,
        daily: bool = False,
        kind: str | None = None,
    ) -> None:
        super().__init__(message)
        self.retry_after_s = retry_after_s
        self.daily = daily
        self.kind = kind or ("rpd" if daily else "rpm")


def _is_quota_error(exc: BaseException) -> bool:
    if not isinstance(exc, genai_errors.ClientError):
        return False
    code = getattr(exc, "code", None) or getattr(exc, "status", None)
    text = str(exc).lower()
    return code == 429 or "quota" in text or "resource_exhausted" in text


def _quota_details(exc: BaseException) -> tuple[float | None, bool]:
    """Extract (retry-after seconds, is-daily-quota) from a Gemini 429."""
    text = str(exc)
    daily = "perday" in text.lower() or "per day" in text.lower()
    retry_after: float | None = None
    raw = getattr(exc, "details", None)
    details: list = []
    if isinstance(raw, dict):
        err = raw.get("error")
        if isinstance(err, dict) and isinstance(err.get("details"), list):
            details = err["details"]
    for item in details:
        if not isinstance(item, dict):
            continue
        delay = item.get("retryDelay")
        if isinstance(delay, str):
            match = re.match(r"(\d+(?:\.\d+)?)s$", delay.strip())
            if match:
                retry_after = float(match.group(1))
        for violation in item.get("violations") or []:
            if not isinstance(violation, dict):
                continue
            quota_id = str(violation.get("quotaId", "")).lower()
            if "perday" in quota_id:
                daily = True
            elif "perminute" in quota_id:
                daily = False
    if retry_after is None:
        match = re.search(
            r"retry in (?:(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?)",
            text,
            re.IGNORECASE,
        )
        if match and any(match.groups()):
            retry_after = (
                int(match.group(1) or 0) * 3600
                + int(match.group(2) or 0) * 60
                + float(match.group(3) or 0)
            )
    return retry_after, daily


def _quota_kind(exc: BaseException) -> str:
    """Map a 429 to the meter it exhausts: rpd, tpm, or rpm."""
    retry_after, daily = _quota_details(exc)
    if daily:
        return "rpd"
    ids: list[str] = []
    raw = getattr(exc, "details", None)
    if isinstance(raw, dict):
        err = raw.get("error")
        if isinstance(err, dict):
            for item in err.get("details") or []:
                if not isinstance(item, dict):
                    continue
                for violation in item.get("violations") or []:
                    if isinstance(violation, dict):
                        ids.append(str(violation.get("quotaId", "")).lower())
    text = " ".join(ids) or str(exc).lower()
    if "token" in text and ("minute" in text or "tpm" in text):
        return "tpm"
    return "rpm"


def _mark_quota(user_id: str | None, exc: BaseException) -> None:
    if not user_id:
        return
    retry_after, daily = _quota_details(exc)
    usage_tracker.mark_quota_exhausted(
        user_id,
        retry_after_s=retry_after,
        daily=daily,
        kind=_quota_kind(exc),
    )


def _quota_error(exc: BaseException) -> GeminiQuotaError:
    retry_after, daily = _quota_details(exc)
    if daily:
        message = (
            "Gemini's daily free-tier quota for this model is reached. "
            "Wait for it to reset or use your own API key in Settings."
        )
    else:
        message = (
            "Gemini quota or rate limit reached for now. Wait about a minute "
            "or use your own API key in Settings."
        )
    return GeminiQuotaError(message, retry_after, daily, _quota_kind(exc))


def classify_gemini_error(exc: BaseException) -> tuple[bool, str]:
    """Return ``(retryable, user_message)`` for a Gemini SDK failure.

    Quota/rate-limit and other 4xx responses fail fast with a clear message;
    only transient server/network/timeout faults are worth retrying.
    """
    if isinstance(exc, genai_errors.ClientError):
        code = getattr(exc, "code", None) or getattr(exc, "status", None)
        text = str(exc)
        lower = text.lower()
        if code == 429 or "quota" in lower or "resource_exhausted" in lower:
            return False, str(_quota_error(exc))
        if code in (401, 403) or "api key" in lower or "api_key" in lower:
            return (
                False,
                "Gemini rejected the API key. Check your key in Settings.",
            )
        return False, "Gemini rejected the request. Check your Settings and try again."
    if isinstance(exc, genai_errors.ServerError):
        return True, "Gemini is temporarily unavailable. Try again in a moment."
    if isinstance(exc, (asyncio.TimeoutError, TimeoutError, httpx.TimeoutException)):
        return True, "Gemini timed out before answering. Try again."
    if isinstance(
        exc, (httpx.HTTPError, ConnectionError, OSError)
    ):
        return True, "Could not reach Gemini. Check your connection and try again."
    if isinstance(exc, RuntimeError):
        return False, str(exc)
    return True, "Gemini could not complete the response. Try again."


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
        "5. Give a complete, thoroughly developed answer that addresses "
        "every part of the question with specific details and evidence from "
        "the context. Do not pad with filler, but do not omit relevant "
        "detail or stop at a bare summary. Use bullet points for lists where "
        "appropriate.\n"
        "6. Never open your answer with a greeting (such as Hello, Hi, Hey, "
        "or Hello again) or a filler acknowledgement. Start directly with "
        "the substantive answer.\n\n"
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

    def __init__(self, api_key: str, user_id: str | None = None) -> None:
        self._client = genai.Client(api_key=api_key)
        self._model = MODEL_NAME
        self._user_id = user_id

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
        count = 0
        async for token in self._stream_with_retry(
            prompt, thinking_level=_thinking_level(reasoning)
        ):
            count += 1
            yield token
        if count == 0:
            raise RuntimeError(
                "Gemini returned an empty response. Try rephrasing the question."
            )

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

    async def document_intro(
        self, filename: str, sample_text: str, page_count: int
    ) -> tuple[str, list[str]]:
        """Return a brief grounded description and starter questions for a PDF."""
        prompt = (
            "You are introducing an uploaded PDF to a reader who has not opened it.\n"
            "Return ONLY JSON with this shape:\n"
            '{"description": "...", "followups": ["...", "...", "..."]}\n'
            "Rules:\n"
            "- description: 1-2 concise sentences saying what this document is about, "
            "grounded strictly in the filename and opening text. Do not invent facts.\n"
            "- followups: 3 specific questions a reader would naturally ask first. "
            "Ground them in the document's actual subject; never write generic prompts "
            'like "Can you summarize this document?" or "Tell me more".\n\n'
            f"Filename: {filename}\nPages: {page_count}\n"
            f'Opening text:\n"""\n{sample_text[:3500]}\n"""'
        )
        text = await self._generate_json(prompt, max_output_tokens=450)
        payload = _parse_json_payload(text)
        if not isinstance(payload, dict):
            raise ValueError("Document intro did not return JSON.")
        description = strip_leading_greeting(
            " ".join(str(payload.get("description") or "").split())
        ).strip()
        followups = _clean_questions(payload.get("followups"), limit=3)
        if not description:
            raise ValueError("Document intro had no description.")
        return description, followups

    async def suggest_followups(
        self,
        query: str,
        answer: str,
        chunks: List[Dict],
        history: List[Dict] | None = None,
    ) -> list[str]:
        """Suggest 3 context-aware next questions for a completed answer."""
        history = history or []
        asked = [
            str(m.get("content", ""))
            for m in history
            if m.get("role") == "user"
        ]
        asked.append(query)
        asked_block = "\n".join(f"- {q[:160]}" for q in asked[-8:]) or "- (none)"
        context_lines = []
        for i, chunk in enumerate(chunks[:5], start=1):
            body = " ".join(
                str(chunk.get("parent_content") or chunk.get("content") or "").split()
            )
            context_lines.append(
                f"[{i}] {chunk.get('filename', 'Document')} "
                f"p.{chunk.get('page_num', '?')}: {body[:700]}"
            )
        recent_lines = []
        for m in history[-4:]:
            role = "User" if m.get("role") == "user" else "Assistant"
            recent_lines.append(f"{role}: {str(m.get('content', ''))[:300]}")
        prompt = (
            "You write follow-up questions for a reader of a PDF chat assistant.\n"
            "Return ONLY a JSON array of 3 concise questions (each under 14 words).\n"
            "Rules:\n"
            "- Ground each question in the document context, answer, and conversation.\n"
            "- Ask about specific details, implications, comparisons, or adjacent "
            "sections the reader is likely to want next.\n"
            "- Never repeat a question already asked, and never offer generic prompts "
            'like "Can you summarize the document?" or "Tell me more".\n'
            "- Every question must be answerable from the document.\n\n"
            f"Questions already asked:\n{asked_block}\n\n"
            f"Recent conversation:\n{chr(10).join(recent_lines) or '(no earlier turns)'}\n\n"
            f"Current question: {query}\n\n"
            f"Answer:\n{answer[:2000]}\n\n"
            f"Document excerpts:\n{chr(10).join(context_lines) or '(no excerpts)'}"
        )
        text = await self._generate_json(prompt, max_output_tokens=260)
        payload = _parse_json_payload(text)
        asked_keys = {_question_key(q) for q in asked}
        return _clean_questions(payload, limit=3, asked=asked_keys)

    async def _generate_json(self, prompt: str, max_output_tokens: int) -> str:
        config = types.GenerateContentConfig(
            thinking_config=types.ThinkingConfig(
                thinking_level=types.ThinkingLevel.MINIMAL
            ),
            response_mime_type="application/json",
            max_output_tokens=max_output_tokens,
            temperature=0.4,
        )
        if self._user_id:
            usage_tracker.begin_request(self._user_id)
        try:
            response = await asyncio.wait_for(
                self._client.aio.models.generate_content(
                    model=self._model,
                    contents=prompt,
                    config=config,
                ),
                timeout=_AUX_TIMEOUT_S,
            )
        except Exception as exc:
            if _is_quota_error(exc):
                _mark_quota(self._user_id, exc)
            raise
        text = getattr(response, "text", None)
        text = text if isinstance(text, str) else ""
        if self._user_id:
            tokens = _usage_tokens(getattr(response, "usage_metadata", None))
            if not tokens:
                tokens = _estimate_tokens(prompt, text)
            usage_tracker.add_tokens(self._user_id, tokens)
        return text

    async def _stream_with_retry(  # noqa: C901 - retry state machine
        self,
        prompt: str,
        thinking_level: types.ThinkingLevel = types.ThinkingLevel.MINIMAL,
    ) -> AsyncGenerator[str, None]:
        """Stream tokens from the async Gemini client, retrying only before
        the first token is yielded.

        Once any token has reached the UI, re-running the whole call would
        duplicate the answer (and burn quota), so mid-stream failures surface
        as one clear error instead. Quota/4xx errors fail fast; only
        transient server/network/timeout faults retry with backoff.
        """
        last_error: BaseException | None = None
        config = types.GenerateContentConfig(
            thinking_config=types.ThinkingConfig(thinking_level=thinking_level)
        )
        for attempt in range(_MAX_RETRIES):
            yielded = False
            usage_metadata: Any = None
            if self._user_id:
                usage_tracker.begin_request(self._user_id)
            try:
                iterator = await asyncio.wait_for(
                    self._client.aio.models.generate_content_stream(
                        model=self._model,
                        contents=prompt,
                        config=config,
                    ),
                    timeout=_STREAM_TIMEOUT_S,
                )
                while True:
                    try:
                        chunk = await asyncio.wait_for(
                            anext(iterator), timeout=_STREAM_TIMEOUT_S
                        )
                    except StopAsyncIteration:
                        break
                    meta = getattr(chunk, "usage_metadata", None)
                    if meta is not None:
                        usage_metadata = meta
                    text = getattr(chunk, "text", None)
                    if text:
                        yielded = True
                        yield text
                if self._user_id:
                    usage_tracker.add_tokens(
                        self._user_id, _usage_tokens(usage_metadata)
                    )
                return
            except (asyncio.CancelledError, GeneratorExit):
                if self._user_id:
                    usage_tracker.add_tokens(
                        self._user_id, _usage_tokens(usage_metadata)
                    )
                raise
            except Exception as exc:
                if self._user_id:
                    usage_tracker.add_tokens(
                        self._user_id, _usage_tokens(usage_metadata)
                    )
                if _is_quota_error(exc):
                    _mark_quota(self._user_id, exc)
                    quota = _quota_error(exc)
                    logger.warning("Gemini quota exhausted: %s", exc)
                    raise quota from exc
                retryable, user_message = classify_gemini_error(exc)
                if yielded:
                    raise RuntimeError(
                        f"Gemini stream interrupted: {user_message}"
                    ) from exc
                last_error = exc
                if not retryable or attempt >= _MAX_RETRIES - 1:
                    logger.warning(
                        "Gemini request failed (%s): %s", type(exc).__name__, exc
                    )
                    raise RuntimeError(user_message) from exc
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
        )
