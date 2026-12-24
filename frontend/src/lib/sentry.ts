import * as Sentry from "@sentry/react";

interface PublicConfig {
  sentry_dsn?: string;
}

/**
 * Enable browser error reporting only when a DSN is available.
 * The DSN comes from the build-time VITE_SENTRY_DSN when set, otherwise from
 * the API's /config endpoint so runtime host secrets work without a rebuild.
 */
export async function initSentry(): Promise<boolean> {
  let dsn = (import.meta.env.VITE_SENTRY_DSN ?? "").trim();
  if (!dsn) {
    try {
      const res = await fetch("/config");
      if (!res.ok) return false;
      const body = (await res.json()) as PublicConfig;
      dsn = (body.sentry_dsn ?? "").trim();
    } catch {
      return false;
    }
  }
  if (!dsn) return false;

  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
    integrations: [Sentry.browserTracingIntegration()]
  });
  return true;
}
