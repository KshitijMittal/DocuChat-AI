import type {
  AuthResponse,
  Conversation,
  DocumentItem,
  DocumentPreview,
  Profile,
  StoredMessage,
  Usage
} from "./types";
import {
  tokenStore,
  refreshAccessToken,
  expireSession
} from "./token";

export const API_BASE: string = import.meta.env.VITE_API_URL ?? "";

let unauthorizedHandler: (() => void) | null = null;

/** Register a callback fired when a request is still unauthorized after a
 * token refresh attempt (i.e. the session is truly dead). */
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface RequestOpts {
  json?: boolean;
  body?: BodyInit | null;
  auth?: boolean;
  retry?: boolean;
}

async function request<T>(
  method: Method,
  path: string,
  opts: RequestOpts = {}
): Promise<T> {
  const useAuth = opts.auth ?? true;

  const buildHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (opts.json) headers["Content-Type"] = "application/json";
    if (useAuth) {
      const token = tokenStore.access;
      if (token) headers["Authorization"] = `Bearer ${token}`;
    }
    return headers;
  };

  const doFetch = () =>
    fetch(`${API_BASE}${path}`, {
      method,
      headers: buildHeaders(),
      body: opts.body ?? undefined
    });

  let res = await doFetch();

  // Access token likely expired: try to refresh once and retry transparently.
  if (res.status === 401 && useAuth && opts.retry !== false) {
    const refreshed = await refreshAccessToken();
    if (refreshed === "ok") {
      res = await doFetch();
    } else if (refreshed === "invalid") {
      unauthorizedHandler?.();
      throw new Error("Session expired. Please sign in again.");
    } else {
      throw new Error(
        "Authentication service is temporarily unavailable. Try again."
      );
    }
  }

  if (!res.ok) {
    if (res.status === 401 && useAuth) {
      expireSession();
      unauthorizedHandler?.();
    }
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
    throw new Error(message);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function login(
  email: string,
  password: string
): Promise<AuthResponse> {
  return request<AuthResponse>("POST", "/auth/login", {
    json: true,
    auth: false,
    retry: false,
    body: JSON.stringify({ email, password })
  });
}

export async function signup(
  email: string,
  password: string
): Promise<AuthResponse> {
  return request<AuthResponse>("POST", "/auth/signup", {
    json: true,
    auth: false,
    retry: false,
    body: JSON.stringify({ email, password })
  });
}

export async function getConversations(): Promise<Conversation[]> {
  return request<Conversation[]>("GET", "/conversations");
}

export async function createConversation(
  title: string,
  documentIds: string[]
): Promise<Conversation> {
  return request<Conversation>("POST", "/conversations", {
    json: true,
    body: JSON.stringify({ title, document_ids: documentIds })
  });
}

export async function renameConversation(
  id: string,
  title: string
): Promise<void> {
  return request<void>("PATCH", `/conversations/${id}`, {
    json: true,
    body: JSON.stringify({ title })
  });
}

export async function deleteConversation(id: string): Promise<void> {
  return request<void>("DELETE", `/conversations/${id}`);
}

export async function getConversationMessages(
  id: string
): Promise<StoredMessage[]> {
  return request<StoredMessage[]>(
    "GET",
    `/conversations/${id}/messages`
  );
}

export async function getDocuments(): Promise<DocumentItem[]> {
  return request<DocumentItem[]>("GET", "/documents");
}

export async function getDocumentPreview(
  id: string
): Promise<DocumentPreview> {
  return request<DocumentPreview>("GET", `/documents/${id}/preview`);
}

export async function getDocumentFile(id: string): Promise<Blob> {
  const path = `/documents/${id}/file`;
  const doFetch = () => {
    const token = tokenStore.access;
    return fetch(`${API_BASE}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
  };
  let res = await doFetch();
  if (res.status === 401) {
    const refreshed = await refreshAccessToken();
    if (refreshed === "ok") {
      res = await doFetch();
    } else if (refreshed === "invalid") {
      expireSession();
      unauthorizedHandler?.();
      throw new Error("Session expired. Please sign in again.");
    } else {
      throw new Error(
        "Authentication service is temporarily unavailable. Try again."
      );
    }
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body && typeof body.detail === "string") message = body.detail;
    } catch {
      // Non-JSON error body; keep the status message.
    }
    throw new Error(message);
  }
  return res.blob();
}

export async function deleteDocument(id: string): Promise<void> {
  return request<void>("DELETE", `/documents/${id}`);
}

export async function getProfile(): Promise<Profile> {
  return request<Profile>("GET", "/profile");
}

export async function putProfile(
  customGeminiKey: string | null,
  name?: string | null
): Promise<void> {
  const body: Record<string, unknown> = {
    custom_gemini_key: customGeminiKey
  };
  if (name !== undefined) body["name"] = name;
  return request<void>("PUT", "/profile", {
    json: true,
    body: JSON.stringify(body)
  });
}

export async function getUsage(): Promise<Usage> {
  return request<Usage>("GET", "/usage");
}

export async function verifyGeminiKey(apiKey: string): Promise<void> {
  await request<void>("POST", "/profile/verify-key", {
    json: true,
    body: JSON.stringify({ api_key: apiKey })
  });
}

export async function getHealth(): Promise<{ status: string }> {
  return request<{ status: string }>("GET", "/health", { auth: false });
}
