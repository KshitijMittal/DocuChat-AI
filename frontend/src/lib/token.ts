const API_BASE: string = import.meta.env.VITE_API_URL ?? "";

const ACCESS_KEY = "dc_access_token";
const REFRESH_KEY = "dc_refresh_token";
const USER_KEY = "dc_user_id";
const EMAIL_KEY = "dc_email";

export interface AuthData {
  access_token: string;
  refresh_token: string;
  user_id: string;
  email: string;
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
  },
  clear(): void {
    [ACCESS_KEY, REFRESH_KEY, USER_KEY, EMAIL_KEY].forEach((k) =>
      localStorage.removeItem(k)
    );
  },
  isSignedIn(): boolean {
    return !!localStorage.getItem(ACCESS_KEY);
  }
};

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

let refreshPromise: Promise<boolean> | null = null;

/** Attempts to mint a new access/refresh pair. Returns true on success. */
export async function refreshAccessToken(): Promise<boolean> {
  const rt = tokenStore.refresh;
  if (!rt) return false;
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: rt })
      });
      if (!res.ok) return false;
      const data = (await res.json()) as AuthData;
      if (!data.access_token) return false;
      tokenStore.set(data);
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/** Refreshes only when the access token is near/at expiry. Returns true if a
 * usable token is present afterwards. */
export async function ensureFreshToken(): Promise<boolean> {
  if (!tokenStore.isSignedIn()) return false;
  if (!isExpired(tokenStore.access, 120)) return true;
  return refreshAccessToken();
}
