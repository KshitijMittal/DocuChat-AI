import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  refreshAccessToken,
  tokenStore,
  isExpired
} from "./token";

const tokens = {
  access_token: "new-access",
  refresh_token: "new-refresh",
  user_id: "u1",
  email: "ada@example.com"
};

function signedIn() {
  tokenStore.set({
    access_token: "old-access",
    refresh_token: "old-refresh",
    user_id: "u1",
    email: "ada@example.com"
  });
}

describe("token refresh classification", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("treats an explicit rejection as invalid and expires the session", async () => {
    signedIn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 401 })
    );

    await expect(refreshAccessToken()).resolves.toBe("invalid");
    expect(tokenStore.access).toBeNull();
    expect(localStorage.getItem("dc_session_expired")).not.toBeNull();
  });

  it("treats a server/network outage as transient and keeps the session", async () => {
    signedIn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down"))
    );

    await expect(refreshAccessToken()).resolves.toBe("transient");
    expect(tokenStore.access).toBe("old-access");
    expect(localStorage.getItem("dc_session_expired")).toBeNull();
  });

  it("stores rotated tokens on success", async () => {
    signedIn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => tokens
      })
    );

    await expect(refreshAccessToken()).resolves.toBe("ok");
    expect(tokenStore.access).toBe("new-access");
    expect(tokenStore.refresh).toBe("new-refresh");
  });

  it("detects expired JWTs", () => {
    const b64 = (obj: object) =>
      btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const past = `x.${b64({ exp: Math.floor(Date.now() / 1000) - 60 })}.y`;
    const future = `x.${b64({ exp: Math.floor(Date.now() / 1000) + 3600 })}.y`;
    expect(isExpired(past)).toBe(true);
    expect(isExpired(future)).toBe(false);
  });
});
