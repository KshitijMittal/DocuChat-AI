import { useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function LoginModal({ open, onClose }: Props) {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "login") await login(email, password);
      else await signup(email, password);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-card bg-surface p-8 shadow-float dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold text-ink dark:text-white">
            DocuChat AI
          </h1>
          <p className="mt-1 text-sm text-muted dark:text-slate-400">
            Sign in to chat with your documents.
          </p>
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <input
            type="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-input border border-slate-300 bg-white px-3 py-2 text-ink outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-input border border-slate-300 bg-white px-3 py-2 text-ink outline-none focus:border-primary dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />

          {error && (
            <div className="rounded-input bg-danger/10 px-3 py-2 text-sm text-danger">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="rounded-input bg-primary px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {loading
              ? "Please wait…"
              : mode === "login"
                ? "Login"
                : "Sign up"}
          </button>
        </form>

        <button
          onClick={() => setMode(mode === "login" ? "signup" : "login")}
          className="mt-4 w-full text-center text-sm text-primary hover:underline"
        >
          {mode === "login"
            ? "Need an account? Sign up"
            : "Have an account? Login"}
        </button>
      </div>
    </div>
  );
}
