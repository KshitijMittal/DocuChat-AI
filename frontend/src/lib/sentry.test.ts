import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@sentry/react", () => ({
  init: vi.fn(),
  browserTracingIntegration: vi.fn(() => ({}))
}));

import * as Sentry from "@sentry/react";
import { initSentry } from "./sentry";

function stubConfig(body: unknown, ok = true) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue({ ok, json: async () => body });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("initSentry", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.mocked(Sentry.init).mockClear();
  });

  it("does not initialise Sentry when no DSN is configured", async () => {
    vi.stubEnv("VITE_SENTRY_DSN", "");
    stubConfig({ sentry_dsn: "" });

    await expect(initSentry()).resolves.toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it("initialises Sentry with the runtime DSN from /config", async () => {
    vi.stubEnv("VITE_SENTRY_DSN", "");
    const fetchMock = stubConfig({
      sentry_dsn: "https://public@example.ingest.sentry.io/1"
    });

    await expect(initSentry()).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith("/config");
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: "https://public@example.ingest.sentry.io/1"
      })
    );
  });

  it("uses a build-time DSN without fetching /config", async () => {
    vi.stubEnv("VITE_SENTRY_DSN", "https://baked@example.ingest.sentry.io/2");
    const fetchMock = stubConfig({ sentry_dsn: "" });

    await expect(initSentry()).resolves.toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: "https://baked@example.ingest.sentry.io/2"
      })
    );
  });

  it("stays disabled when /config fails", async () => {
    vi.stubEnv("VITE_SENTRY_DSN", "");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(initSentry()).resolves.toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });
});
