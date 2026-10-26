"""In-memory rolling-window usage tracker for the TPM / RPM / RPD meters.

Single HF container deployment: an in-process dict is sufficient and adds no
dependencies. For multi-instance deployments, persist the samples to a
``usage_log`` table (or Redis) so the meters aggregate across replicas.

Counts are approximate: token usage is estimated from generated character
length (~4 chars/token) because the Gemini streaming API does not return exact
token counts. The meters are display-only; hard quota enforcement is delegated
to Google's API.
"""

from __future__ import annotations

import time

from api.config import settings

_TPM_WINDOW = 60.0      # seconds
_RPM_WINDOW = 60.0
_RPD_WINDOW = 86_400.0  # 1 day
_CHARS_PER_TOKEN = 4


class UsageTracker:
    def __init__(self) -> None:
        # user_id -> {"tpm": [(ts, tokens)], "rpm": [ts], "rpd": [ts]}
        self._data: dict[str, dict] = {}

    def record(self, user_id: str, generated_chars: int) -> None:
        tokens = max(1, generated_chars // _CHARS_PER_TOKEN)
        now = time.time()
        bucket = self._data.setdefault(
            user_id, {"tpm": [], "rpm": [], "rpd": []}
        )
        bucket["tpm"].append((now, tokens))
        bucket["rpm"].append(now)
        bucket["rpd"].append(now)
        self._prune(user_id, now)

    def _prune(self, user_id: str, now: float) -> None:
        b = self._data[user_id]
        b["tpm"] = [
            (t, n) for (t, n) in b["tpm"] if now - t <= _TPM_WINDOW
        ]
        b["rpm"] = [t for t in b["rpm"] if now - t <= _RPM_WINDOW]
        b["rpd"] = [t for t in b["rpd"] if now - t <= _RPD_WINDOW]

    def snapshot(self, user_id: str) -> dict:
        now = time.time()
        self._prune(user_id, now)
        b = self._data.get(user_id, {"tpm": [], "rpm": [], "rpd": []})
        tpm = sum(n for _, n in b["tpm"])
        rpm = len(b["rpm"])
        rpd = len(b["rpd"])
        return {
            "tpm": tpm,
            "rpm": rpm,
            "rpd": rpd,
            "tpm_limit": settings.TPM_LIMIT,
            "rpm_limit": settings.RPM_LIMIT,
            "rpd_limit": settings.RPD_LIMIT,
        }


usage_tracker = UsageTracker()
