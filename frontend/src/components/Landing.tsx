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

export default function Landing() {
  const { login, signup, sessionExpired } = useAuth();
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

            {error && (
              <p className="rounded border border-danger/40 bg-danger/10 px-2.5 py-2 text-xs leading-relaxed text-danger">
                {error}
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
