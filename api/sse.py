"""Server-Sent Events helper."""

from __future__ import annotations

import json
from typing import Any


def sse(payload: dict[str, Any]) -> str:
    """Format a dict as an SSE `data:` frame."""
    return f"data: {json.dumps(payload, default=str)}\n\n"
