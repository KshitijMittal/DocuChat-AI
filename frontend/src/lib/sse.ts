import type {
  ChatRequest,
  ChatEventType,
  UploadEventType
} from "./types";
import { tokenStore, ensureFreshToken } from "./token";

export const API_BASE: string = import.meta.env.VITE_API_URL ?? "";

/**
 * Reads a `text/event-stream` response body from a fetch POST and invokes
 * `onEvent` for every parsed `data:` JSON payload. Returns the raw Response so
 * the caller can abort via an AbortController if needed.
 */
async function readSSE(
  url: string,
  init: RequestInit,
  onEvent: (raw: string) => void
): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const text = await res.text();
      if (text) message = text;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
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
  return res;
}

export async function streamChat(
  req: ChatRequest,
  onEvent: (event: ChatEventType) => void,
  signal?: AbortSignal
): Promise<void> {
  await ensureFreshToken();
  await readSSE(
    `${API_BASE}/api/chat`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenStore.access ?? ""}`
      },
      body: JSON.stringify(req),
      signal
    },
    (payload) => {
      try {
        onEvent(JSON.parse(payload) as ChatEventType);
      } catch {
        /* ignore malformed payloads */
      }
    }
  );
}

export async function streamUpload(
  file: File,
  onEvent: (event: UploadEventType) => void,
  signal?: AbortSignal
): Promise<void> {
  await ensureFreshToken();
  const form = new FormData();
  form.append("file", file);
  await readSSE(
    `${API_BASE}/documents/upload`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenStore.access ?? ""}`
      },
      body: form,
      signal
    },
    (payload) => {
      try {
        onEvent(JSON.parse(payload) as UploadEventType);
      } catch {
        /* ignore malformed payloads */
      }
    }
  );
}
