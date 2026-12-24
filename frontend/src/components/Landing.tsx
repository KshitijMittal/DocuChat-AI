import { useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { cn } from "../lib/cn";
import Brand from "./Brand";
import { DocumentIcon, SearchIcon, ShieldIcon } from "./icons";

const FEATURES = [
  {
    icon: DocumentIcon,
    title: "Cited answers",
    body: "Every claim carries a footnote to the page it came from, with a relevance score."
  },
  {
    icon: SearchIcon,
    title: "Hybrid retrieval",
    body: "Vector similarity fused with full-text ranking, so exact terms survive."
  },
  {
    icon: ShieldIcon,
    title: "Private by default",
    body: "Each document and conversation is isolated to your account at the database."
  }
];

function GoogleIcon() {
  return (
    <svg viewBox="0 0 18 18" className="h-4 w-4" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

export default function Landing() {
  const { login, signup, loginWithGoogle, oauthError, sessionExpired } =
    useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === "login") await login(email, password);
      else if (!(await signup(email, password))) {
        setNotice("Check your inbox to confirm your email, then sign in.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  async function onGoogle() {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  const shownError = error ?? oauthError;

  return (
    <div className="relative flex min-h-0 flex-1 overflow-y-auto">
      <div className="m-auto grid w-full max-w-[1040px] items-center gap-10 px-6 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
        <section className="max-w-[46ch]">
          <Brand />

          <h1 className="rise mt-8 text-4xl font-semibold tracking-[-0.04em] text-ink">
            Ask the document.
          </h1>
          <p
            className="rise mt-3 text-md leading-relaxed text-ink-2"
            style={{ animationDelay: "40ms" }}
          >
            Upload a PDF and interrogate it. DocuChat answers with footnotes to
            the page, so you can verify instead of trust.
          </p>

          <div
            className="rule-ticks rise mt-8 w-full opacity-40"
            aria-hidden="true"
            style={{ animationDelay: "80ms" }}
          />

          <ul
            className="rise mt-6 space-y-4"
            style={{ animationDelay: "120ms" }}
          >
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded border border-line bg-surface">
                  <Icon
                    className="h-3.5 w-3.5 text-ink-2"
                    strokeWidth={1.75}
                  />
                </span>
                <div>
                  <p className="text-[12.5px] font-medium text-ink">{title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-2">
                    {body}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rise rounded-xl border border-line bg-surface p-5 shadow-raised sm:p-6"
          style={{ animationDelay: "60ms" }}
        >
          <div className="mb-5 flex rounded-md border border-line bg-surface-2 p-0.5">
            {(["login", "signup"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setMode(value);
                  setError(null);
                  setNotice(null);
                }}
                className={cn(
                  "h-10 flex-1 rounded text-xs font-medium transition-colors",
                  mode === value
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-2 hover:text-ink"
                )}
              >
                {value === "login" ? "Sign in" : "Create account"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onGoogle}
            disabled={loading}
            className="btn btn-secondary w-full"
          >
            <GoogleIcon />
            Continue with Google
          </button>

          <div className="my-4 flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            <span className="text-2xs uppercase tracking-wider text-ink-3">
              or
            </span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <div>
              <label htmlFor="email" className="mb-1 block text-xs text-ink-2">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1 block text-xs text-ink-2"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field"
              />
            </div>

            {sessionExpired && !notice && (
              <p
                role="status"
                className="rounded border border-warning/40 bg-warning/10 px-2.5 py-2 text-xs leading-relaxed text-ink-2"
              >
                Your session expired. Sign in again to continue where you left
                off.
              </p>
            )}

            {shownError && (
              <p className="rounded border border-danger/40 bg-danger/10 px-2.5 py-2 text-xs leading-relaxed text-danger">
                {shownError}
              </p>
            )}

            {notice && (
              <p className="rounded border border-line bg-surface-2 px-2.5 py-2 text-xs leading-relaxed text-ink-2">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary mt-1 w-full"
            >
              {loading
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>

          <p className="mt-4 text-2xs leading-relaxed text-ink-3">
            {mode === "login"
              ? "First time here? Your account is created automatically on the tab above."
              : "You can sign in with the same email afterwards."}
          </p>
        </section>
      </div>
    </div>
  );
}
