import type { ChatRequest, ChatEventType, UploadEventType } from "./types";
import {
  tokenStore,
  isExpired,
  refreshAccessToken,
  expireSession
} from "./token";

export const API_BASE: string = import.meta.env.VITE_API_URL ?? "";

function authHeaders(): Record<string, string> {
  const token = tokenStore.access;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function prepareAuth(): Promise<void> {
  if (!tokenStore.isSignedIn()) {
    throw new Error("Session expired. Please sign in again.");
  }
  if (isExpired(tokenStore.access, 120)) {
    const result = await refreshAccessToken();
    if (result === "invalid") {
      throw new Error("Session expired. Please sign in again.");
    }
    if (result === "transient") {
      throw new Error(
        "Authentication service is temporarily unavailable. Try again."
      );
    }
  }
}

async function errorDetail(res: Response): Promise<string> {
  let message = `Request failed (${res.status})`;
  try {
    const body = await res.json();
    if (body && typeof body.detail === "string") message = body.detail;
    else if (body && typeof body.message === "string") message = body.message;
  } catch {
    try {
      const text = await res.text();
      if (text) message = text;
    } catch {
      // Body is already consumed or unreadable; keep the status message.
    }
  }
  return message;
}

/**
 * Fetch an SSE POST with the same refresh-once-on-401 behavior as JSON calls.
 * Throws a readable error (session expired / outage / server detail).
 */
async function fetchSSE(
  url: string,
  makeInit: () => RequestInit
): Promise<Response> {
  await prepareAuth();
  let res = await fetch(url, makeInit());
  if (res.status === 401) {
    const refreshed = await refreshAccessToken();
    if (refreshed === "ok") {
      res = await fetch(url, makeInit());
    } else if (refreshed === "invalid") {
      throw new Error("Session expired. Please sign in again.");
    } else {
      throw new Error(
        "Authentication service is temporarily unavailable. Try again."
      );
    }
    if (res.status === 401) {
      expireSession();
      throw new Error("Session expired. Please sign in again.");
    }
  }
  if (!res.ok) throw new Error(await errorDetail(res));
  return res;
}

/**
 * Reads a `text/event-stream` response body and invokes `onEvent` for every
 * parsed `data:` JSON payload.
 */
async function readSSE(
  res: Response,
  onEvent: (raw: string) => void
): Promise<void> {
  if (!res.body) throw new Error("No response body for stream");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // SSE events are separated by a blank line (\n\n).
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const chunk = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);

      for (const line of chunk.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload) onEvent(payload);
      }
    }
  }
}

export async function streamChat(
  req: ChatRequest,
  onEvent: (event: ChatEventType) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetchSSE(`${API_BASE}/api/chat`, () => ({
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders()
    },
    body: JSON.stringify(req),
    signal
  }));
  await readSSE(res, (payload) => {
    try {
      onEvent(JSON.parse(payload) as ChatEventType);
    } catch (err) {
      console.warn("Skipping malformed chat SSE event", err);
    }
  });
}

export async function streamUpload(
  file: File,
  onEvent: (event: UploadEventType) => void,
  signal?: AbortSignal,
  conversationId?: string | null
): Promise<void> {
  const res = await fetchSSE(`${API_BASE}/documents/upload`, () => {
    const form = new FormData();
    form.append("file", file);
    if (conversationId) form.append("conversation_id", conversationId);
    return {
      method: "POST",
      headers: authHeaders(),
      body: form,
      signal
    };
  });
  await readSSE(res, (payload) => {
    try {
      onEvent(JSON.parse(payload) as UploadEventType);
    } catch (err) {
      console.warn("Skipping malformed upload SSE event", err);
    }
  });
}
