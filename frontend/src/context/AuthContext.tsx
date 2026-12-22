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
import { tokenStore, ensureFreshToken } from "../lib/token";
import type { AuthResponse } from "../lib/types";

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  userId: string | null;
  email: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Resolves false when the account needs email confirmation. */
  signup: (email: string, password: string) => Promise<boolean>;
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

  /* Keep the session alive: refresh the access token before it expires so the
   * user stays signed in across long idle periods (hours/days). */
  useEffect(() => {
    if (!tokenStore.isSignedIn()) return;
    void ensureFreshToken();
    const interval = setInterval(() => void ensureFreshToken(), 5 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void ensureFreshToken();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const apply = useCallback((auth: AuthResponse) => {
    tokenStore.set(auth);
    setAccessToken(auth.access_token);
    setRefreshToken(auth.refresh_token);
    setUserId(auth.user_id);
    setEmail(auth.email);
  }, []);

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

  const logout = useCallback(() => {
    tokenStore.clear();
    setAccessToken(null);
    setRefreshToken(null);
    setUserId(null);
    setEmail(null);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      accessToken,
      refreshToken,
      userId,
      email,
      isAuthenticated: !!accessToken,
      login,
      signup,
      logout
    }),
    [accessToken, refreshToken, userId, email, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
