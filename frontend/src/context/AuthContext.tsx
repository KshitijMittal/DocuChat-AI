import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { login as apiLogin, signup as apiSignup } from "../lib/api";
import { finishGoogleSignIn, startGoogleSignIn } from "../lib/oauth";
import {
  tokenStore,
  ensureFreshToken,
  isExpired,
  AUTH_EVENT,
  SESSION_EXPIRED_EVENT
} from "../lib/token";
import type { AuthResponse } from "../lib/types";

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  userId: string | null;
  email: string | null;
  isAuthenticated: boolean;
  /** True after the session was explicitly rejected (not a transient outage). */
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Resolves false when the account needs email confirmation. */
  signup: (email: string, password: string) => Promise<boolean>;
  /** Redirects to Google; resolves only if the redirect could not start. */
  loginWithGoogle: () => Promise<void>;
  /** Failure message from a Google redirect callback, if any. */
  oauthError: string | null;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [accessToken, setAccessToken] = useState<string | null>(
    () => tokenStore.access
  );
  const [refreshToken, setRefreshToken] = useState<string | null>(
    () => tokenStore.refresh
  );
  const [userId, setUserId] = useState<string | null>(() => tokenStore.userId);
  const [email, setEmail] = useState<string | null>(() => tokenStore.email);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [oauthError, setOAuthError] = useState<string | null>(null);

  const sync = useCallback(() => {
    setAccessToken(tokenStore.access);
    setRefreshToken(tokenStore.refresh);
    setUserId(tokenStore.userId);
    setEmail(tokenStore.email);
  }, []);

  /* Keep in sync with token refreshes/expiry (including other tabs). */
  useEffect(() => {
    const onExpired = () => {
      sync();
      setSessionExpired(true);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "dc_session_expired") {
        setSessionExpired(true);
        return;
      }
      if (!e.key || e.key.startsWith("dc_")) sync();
    };
    window.addEventListener(AUTH_EVENT, sync);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(AUTH_EVENT, sync);
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
      window.removeEventListener("storage", onStorage);
    };
  }, [sync]);

  /* Keep the session alive: refresh the access token before it expires so the
   * user stays signed in across long idle periods. Transient failures retry. */
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const refresh = async () => {
      const ok = await ensureFreshToken();
      if (
        !ok &&
        !cancelled &&
        tokenStore.isSignedIn() &&
        isExpired(tokenStore.access, 0)
      ) {
        retryTimer = setTimeout(() => void refresh(), 10_000);
      }
    };

    void refresh();
    const interval = setInterval(() => void refresh(), 5 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(interval);
      if (retryTimer) clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [accessToken]);

  const apply = useCallback((auth: AuthResponse) => {
    tokenStore.set(auth);
    localStorage.removeItem("dc_session_expired");
    setAccessToken(auth.access_token);
    setRefreshToken(auth.refresh_token);
    setUserId(auth.user_id);
    setEmail(auth.email);
    setSessionExpired(false);
    setOAuthError(null);
  }, []);

  /* Complete a Google redirect callback, if the URL carries one. */
  useEffect(() => {
    void (async () => {
      try {
        const auth = await finishGoogleSignIn();
        if (auth) apply(auth);
      } catch (err) {
        setOAuthError(
          err instanceof Error ? err.message : "Google sign-in failed. Try again."
        );
      }
    })();
  }, [apply]);

  const login = useCallback(
    async (mail: string, password: string) => {
      const auth = await apiLogin(mail, password);
      apply(auth);
    },
    [apply]
  );

  const signup = useCallback(
    async (mail: string, password: string) => {
      const auth = await apiSignup(mail, password);
      if (!auth.access_token) return false;
      apply(auth);
      return true;
    },
    [apply]
  );

  const loginWithGoogle = useCallback(async () => {
    setOAuthError(null);
    await startGoogleSignIn();
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    localStorage.removeItem("dc_session_expired");
    setAccessToken(null);
    setRefreshToken(null);
    setUserId(null);
    setEmail(null);
    setSessionExpired(false);
    setOAuthError(null);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      accessToken,
      refreshToken,
      userId,
      email,
      isAuthenticated: !!accessToken,
      sessionExpired,
      login,
      signup,
      loginWithGoogle,
      oauthError,
      logout
    }),
    [
      accessToken,
      refreshToken,
      userId,
      email,
      sessionExpired,
      login,
      signup,
      loginWithGoogle,
      oauthError,
      logout
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
