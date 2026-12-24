import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  signInWithOAuth: vi.fn(),
  exchangeCodeForSession: vi.fn()
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient
}));

const CONFIG = {
  supabase_url: "https://example.supabase.co/",
  supabase_anon_key: "publishable-key"
};

function mockConfig(body: Record<string, string> = CONFIG) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => body })
  );
}

async function loadOauth() {
  vi.resetModules();
  return import("./oauth");
}

describe("oauth", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, "", "/");
    mocks.createClient.mockReset();
    mocks.signInWithOAuth.mockReset();
    mocks.exchangeCodeForSession.mockReset();
    mocks.createClient.mockReturnValue({
      auth: {
        signInWithOAuth: mocks.signInWithOAuth,
        exchangeCodeForSession: mocks.exchangeCodeForSession
      }
    });
    mockConfig();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("starts Google sign-in with runtime config and returns to the app root", async () => {
    mocks.signInWithOAuth.mockResolvedValue({ error: null });
    const { startGoogleSignIn } = await loadOauth();

    await startGoogleSignIn();

    expect(fetch).toHaveBeenCalledWith("/config");
    expect(mocks.createClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "publishable-key",
      expect.objectContaining({
        auth: expect.objectContaining({
          flowType: "pkce",
          persistSession: true,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storage: expect.any(Object)
        })
      })
    );
    expect(mocks.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/` }
    });
  });

  it("persists only the PKCE verifier across the redirect", async () => {
    mocks.signInWithOAuth.mockResolvedValue({ error: null });
    const { startGoogleSignIn } = await loadOauth();

    await startGoogleSignIn();

    expect(localStorage.getItem("supabase.auth.token-code-verifier")).toBeNull();
    const options = mocks.createClient.mock.calls[0]?.[2] as {
      auth: {
        storage: {
          getItem: (key: string) => string | null;
          setItem: (key: string, value: string) => void;
          removeItem: (key: string) => void;
        };
      };
    };
    const { storage } = options.auth;
    storage.setItem("supabase.auth.token-code-verifier", "verifier");
    storage.setItem("supabase.auth.token", "session");

    expect(localStorage.getItem("supabase.auth.token-code-verifier")).toBe(
      "verifier"
    );
    expect(localStorage.getItem("supabase.auth.token")).toBeNull();
    expect(storage.getItem("supabase.auth.token")).toBe("session");
    storage.removeItem("supabase.auth.token-code-verifier");
    expect(localStorage.getItem("supabase.auth.token-code-verifier")).toBeNull();
  });

  it("explains when Google sign-in is not configured", async () => {
    mockConfig({});
    const { startGoogleSignIn } = await loadOauth();

    await expect(startGoogleSignIn()).rejects.toThrow(/not configured/i);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("exchanges a callback code, clears the URL, and returns the session", async () => {
    window.history.replaceState({}, "", "/?code=one-time-code");
    mocks.exchangeCodeForSession.mockResolvedValue({
      data: {
        session: {
          access_token: "at",
          refresh_token: "rt",
          user: { id: "u1", email: "user@example.com" }
        }
      },
      error: null
    });
    const { finishGoogleSignIn } = await loadOauth();

    await expect(finishGoogleSignIn()).resolves.toEqual({
      access_token: "at",
      refresh_token: "rt",
      user_id: "u1",
      email: "user@example.com"
    });
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("one-time-code");
    expect(window.location.search).toBe("");
  });

  it("clears an OAuth error callback and reports the provider detail", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    window.history.replaceState(
      {},
      "",
      "/?error=access_denied&error_code=access_denied&error_description=User+denied+access"
    );
    const { finishGoogleSignIn } = await loadOauth();

    await expect(finishGoogleSignIn()).rejects.toThrow(
      /cancelled or failed \(User denied access\)/i
    );
    expect(window.location.search).toBe("");
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalled();
  });

  it("reports when the code exchange fails", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    window.history.replaceState({}, "", "/?code=one-time-code");
    mocks.exchangeCodeForSession.mockResolvedValue({
      data: { session: null },
      error: { message: "invalid request: both auth code and code verifier should be non-empty" }
    });
    const { finishGoogleSignIn } = await loadOauth();

    await expect(finishGoogleSignIn()).rejects.toThrow(
      /could not be completed/i
    );
    expect(consoleError).toHaveBeenCalled();
  });

  it("does nothing on a normal page load", async () => {
    const { finishGoogleSignIn } = await loadOauth();

    await expect(finishGoogleSignIn()).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
