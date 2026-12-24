"""In-memory rolling-window usage tracker for the TPM / RPM / RPD meters.

Single-container deployment (Render Free): an in-process dict is sufficient
and adds no dependencies. For multi-instance deployments, persist the samples
to a ``usage_log`` table (or Redis) so the meters aggregate across replicas.

Every actual Gemini API request is recorded once (RPM and RPD), and tokens are
added from the provider's ``usage_metadata`` (or an input-token estimate for
endpoints that omit usage metadata, e.g. embeddings). The meters are
display-only; hard quota enforcement is delegated to Google's API.
"""

from __future__ import annotations

import threading
import time

from api.config import settings

_TPM_WINDOW = 60.0      # seconds
_RPM_WINDOW = 60.0
_RPD_WINDOW = 86_400.0  # 1 day


class UsageTracker:
    def __init__(self) -> None:
        # user_id -> {"tpm": [(ts, tokens)], "rpm": [ts], "rpd": [ts]}
        self._data: dict[str, dict] = {}
        # user_id -> {"expires": ts, "kind": "tpm" | "rpm" | "rpd"}
        self._quota_exhausted: dict[str, dict] = {}
        self._lock = threading.Lock()

    def _bucket(self, user_id: str, now: float) -> dict:
        bucket = self._data.setdefault(
            user_id, {"tpm": [], "rpm": [], "rpd": []}
        )
        self._prune(bucket, now)
        return bucket

    def begin_request(self, user_id: str) -> None:
        """Count one Gemini API request against RPM and RPD."""
        now = time.time()
        with self._lock:
            bucket = self._bucket(user_id, now)
            bucket["rpm"].append(now)
            bucket["rpd"].append(now)

    def add_tokens(self, user_id: str, tokens: int) -> None:
        """Record exact/estimated tokens for one Gemini API request."""
        if tokens <= 0:
            return
        now = time.time()
        with self._lock:
            bucket = self._bucket(user_id, now)
            bucket["tpm"].append((now, int(tokens)))

    @staticmethod
    def _prune(bucket: dict, now: float) -> None:
        bucket["tpm"] = [
            (t, n) for (t, n) in bucket["tpm"] if now - t <= _TPM_WINDOW
        ]
        bucket["rpm"] = [t for t in bucket["rpm"] if now - t <= _RPM_WINDOW]
        bucket["rpd"] = [t for t in bucket["rpd"] if now - t <= _RPD_WINDOW]

    def mark_quota_exhausted(
        self,
        user_id: str,
        retry_after_s: float | None = None,
        daily: bool = True,
        kind: str | None = None,
    ) -> None:
        """Reflect a real provider quota rejection in the matching meter.

        The local rolling counters cannot see Gemini-side limits, so when the
        API says quota is spent, pin the affected meter at its limit until the
        provider's retry delay (or the next UTC day) elapses.
        """
        now = time.time()
        if retry_after_s and retry_after_s > 0:
            until = now + retry_after_s
        elif daily:
            until = (now // 86_400 + 1) * 86_400
        else:
            until = now + 60.0
        bucket_kind = kind if kind in ("tpm", "rpm", "rpd") else (
            "rpd" if daily else "rpm"
        )
        with self._lock:
            self._quota_exhausted[user_id] = {
                "expires": until,
                "kind": bucket_kind,
            }

    def snapshot(self, user_id: str) -> dict:
        now = time.time()
        with self._lock:
            bucket = self._data.get(user_id)
            if bucket is not None:
                self._prune(bucket, now)
                tpm = sum(n for _, n in bucket["tpm"])
                rpm = len(bucket["rpm"])
                rpd = len(bucket["rpd"])
            else:
                tpm = rpm = rpd = 0
            quota = self._quota_exhausted.get(user_id)
            if quota and now < quota["expires"]:
                if quota["kind"] == "rpd":
                    rpd = max(rpd, settings.RPD_LIMIT)
                elif quota["kind"] == "tpm":
                    tpm = max(tpm, settings.TPM_LIMIT)
                else:
                    rpm = max(rpm, settings.RPM_LIMIT)
            elif quota:
                self._quota_exhausted.pop(user_id, None)
        return {
            "tpm": tpm,
            "rpm": rpm,
            "rpd": rpd,
            "tpm_limit": settings.TPM_LIMIT,
            "rpm_limit": settings.RPM_LIMIT,
            "rpd_limit": settings.RPD_LIMIT,
        }


usage_tracker = UsageTracker()
