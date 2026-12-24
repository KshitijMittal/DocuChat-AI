import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthResponse } from "./types";

interface PublicConfig {
  supabase_url?: string;
  supabase_anon_key?: string;
}

let client: SupabaseClient | null = null;

/** Keep the PKCE verifier across the full-page redirect; never persist the Supabase session itself (the app owns its tokens). */
function pkceStorage() {
  const memory = new Map<string, string>();
  const isVerifier = (key: string): boolean => key.includes("code-verifier");
  return {
    getItem: (key: string): string | null =>
      isVerifier(key) ? localStorage.getItem(key) : (memory.get(key) ?? null),
    setItem: (key: string, value: string): void => {
      if (isVerifier(key)) localStorage.setItem(key, value);
      else memory.set(key, value);
    },
    removeItem: (key: string): void => {
      if (isVerifier(key)) localStorage.removeItem(key);
      else memory.delete(key);
    }
  };
}

async function getClient(): Promise<SupabaseClient> {
  if (client) return client;
  let body: PublicConfig;
  try {
    const res = await fetch("/config");
    if (!res.ok) throw new Error("bad status");
    body = (await res.json()) as PublicConfig;
  } catch {
    throw new Error("Sign-in service is unavailable. Try again.");
  }
  const url = (body.supabase_url ?? "").trim().replace(/\/+$/, "");
  const key = (body.supabase_anon_key ?? "").trim();
  if (!url || !key) throw new Error("Google sign-in is not configured.");
  // Loaded on demand so the SDK stays out of the initial bundle.
  const { createClient } = await import("@supabase/supabase-js");
  client = createClient(url, key, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage: pkceStorage()
    }
  });
  return client;
}

/** Redirects the browser to Google via Supabase (PKCE). */
export async function startGoogleSignIn(): Promise<void> {
  const supabase = await getClient();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/` }
  });
  if (error) throw new Error("Could not start Google sign-in. Try again.");
}

function hasCallbackParams(search: string): boolean {
  const params = new URLSearchParams(search);
  return params.has("code") || params.has("error");
}

/**
 * Completes the Google redirect. Returns null when this is not a callback;
 * throws a user-facing message when the provider or code exchange failed.
 */
export async function finishGoogleSignIn(): Promise<AuthResponse | null> {
  if (!hasCallbackParams(window.location.search)) return null;
  const params = new URLSearchParams(window.location.search);
  // Strip the single-use code before awaiting so a reload cannot replay it.
  window.history.replaceState({}, document.title, window.location.pathname);

  if (params.has("error")) {
    console.error("Google sign-in callback error", {
      error: params.get("error"),
      error_code: params.get("error_code"),
      error_description: params.get("error_description")
    });
    const detail = (
      params.get("error_description") ||
      params.get("error_code") ||
      params.get("error") ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180);
    throw new Error(
      detail
        ? `Google sign-in was cancelled or failed (${detail}). Try again.`
        : "Google sign-in was cancelled or failed. Try again."
    );
  }
  const code = params.get("code");
  if (!code) return null;

  const supabase = await getClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  const session = data.session;
  const email = session?.user.email;
  if (error || !session || !email) {
    console.error("Google sign-in code exchange failed", error);
    throw new Error("Google sign-in could not be completed. Try again.");
  }
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    user_id: session.user.id,
    email
  };
}
