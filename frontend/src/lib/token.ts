const API_BASE: string = import.meta.env.VITE_API_URL ?? "";

const ACCESS_KEY = "dc_access_token";
const REFRESH_KEY = "dc_refresh_token";
const USER_KEY = "dc_user_id";
const EMAIL_KEY = "dc_email";
const LOCK_KEY = "dc_refresh_lock";

export const AUTH_EVENT = "dc:auth";
export const SESSION_EXPIRED_EVENT = "dc:session-expired";

export interface AuthData {
  access_token: string;
  refresh_token: string;
  user_id: string;
  email: string;
}

function emit(name: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(name));
}

/** Single source of truth for auth tokens (localStorage-backed). */
export const tokenStore = {
  get access(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  },
  get userId(): string | null {
    return localStorage.getItem(USER_KEY);
  },
  get email(): string | null {
    return localStorage.getItem(EMAIL_KEY);
  },
  set(auth: AuthData): void {
    localStorage.setItem(ACCESS_KEY, auth.access_token);
    localStorage.setItem(REFRESH_KEY, auth.refresh_token);
    localStorage.setItem(USER_KEY, auth.user_id);
    localStorage.setItem(EMAIL_KEY, auth.email);
    emit(AUTH_EVENT);
  },
  clear(): void {
    [ACCESS_KEY, REFRESH_KEY, USER_KEY, EMAIL_KEY].forEach((k) =>
      localStorage.removeItem(k)
    );
    emit(AUTH_EVENT);
  },
  isSignedIn(): boolean {
    return !!localStorage.getItem(ACCESS_KEY);
  }
};

/** Clears tokens and notifies listeners that the session truly expired. */
export function expireSession(): void {
  tokenStore.clear();
  try {
    localStorage.setItem("dc_session_expired", String(Date.now()));
  } catch {
    // localStorage can be unavailable (for example in private mode).
  }
  emit(SESSION_EXPIRED_EVENT);
}

function decodeExp(token: string | null): number | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(normalized));
    return typeof json.exp === "number" ? json.exp : null;
  } catch {
    return null;
  }
}

/** True when the token is expired or within `skewSeconds` of expiring. */
export function isExpired(token: string | null, skewSeconds = 60): boolean {
  const exp = decodeExp(token);
  if (exp === null) return false;
  return Date.now() / 1000 > exp - skewSeconds;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type RefreshResult = "ok" | "invalid" | "transient";

let refreshPromise: Promise<RefreshResult> | null = null;

async function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = (
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          locks?: { request: <R>(name: string, cb: () => Promise<R>) => Promise<R> };
        }).locks
      : undefined
  );
  if (locks?.request) return locks.request("docuchat-token-refresh", fn);

  // Fallback for browsers without Web Locks: a short localStorage mutex.
  const stamp = String(Date.now());
  for (let i = 0; i < 100; i += 1) {
    const held = localStorage.getItem(LOCK_KEY);
    if (!held || Date.now() - Number(held) > 12000) {
      localStorage.setItem(LOCK_KEY, stamp);
      break;
    }
    await sleep(100);
  }
  try {
    return await fn();
  } finally {
    if (localStorage.getItem(LOCK_KEY) === stamp) {
      localStorage.removeItem(LOCK_KEY);
    }
  }
}

async function requestRefresh(refreshToken: string): Promise<RefreshResult> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken })
      });
      if (res.ok) {
        const data = (await res.json()) as AuthData;
        if (!data.access_token || !data.refresh_token) return "invalid";
        tokenStore.set(data);
        return "ok";
      }
      // Explicit rejection of the refresh token: the session is truly dead.
      if ([400, 401, 403].includes(res.status)) return "invalid";
      // 5xx / 429 / other -> transient, worth retrying.
    } catch {
      /* network failure -> transient */
    }
    if (attempt < 2) await sleep(300 * 2 ** attempt);
  }
  return "transient";
}

/**
 * Refreshes the access token. Returns:
 *  - "ok": new tokens stored
 *  - "invalid": refresh token rejected; tokens cleared + session-expired event
 *  - "transient": upstream/network failure; tokens kept so the user stays in
 */
export async function refreshAccessToken(): Promise<RefreshResult> {
  const rt = tokenStore.refresh;
  if (!rt) return "invalid";
  if (refreshPromise) return refreshPromise;

  refreshPromise = withRefreshLock(async (): Promise<RefreshResult> => {
    const latest = tokenStore.refresh;
    if (!latest) return "invalid";
    // Another tab rotated the pair while we waited for the lock.
    if (latest !== rt && tokenStore.access) return "ok";
    const result = await requestRefresh(latest);
    if (result === "invalid") expireSession();
    return result;
  }).finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

/** Refreshes only when the access token is near/at expiry. Returns true if a
 * usable token is present afterwards. Transient failures keep the session. */
export async function ensureFreshToken(): Promise<boolean> {
  if (!tokenStore.isSignedIn()) return false;
  if (!isExpired(tokenStore.access, 120)) return true;
  return (await refreshAccessToken()) === "ok";
}
