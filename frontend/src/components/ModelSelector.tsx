import { useEffect, useRef, useState } from "react";
import { ChevronDownIcon, KeyIcon, ModelIcon } from "./icons";

export const MODELS: { id: string; label: string }[] = [
  { id: "gemini-3.6-flash", label: "gemini-3.6-flash" }
];

export function modelLabel(id: string): string {
  return MODELS.find((m) => m.id === id)?.label ?? id;
}

interface Props {
  model: string;
  byok: string;
  byokVerified: boolean;
  onOpenPreferences: () => void;
  onVerify: (key: string) => Promise<boolean>;
  onClear: () => void;
}

export default function ModelSelector({
  model,
  byok,
  byokVerified,
  onOpenPreferences,
  onVerify,
  onClear
}: Props) {
  const [open, setOpen] = useState(false);
  const [byokOpen, setByokOpen] = useState(false);
  const [keyInput, setKeyInput] = useState(byok);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);

  // Keep the local key field in sync if the stored key changes elsewhere.
  useEffect(() => {
    setKeyInput(byok);
  }, [byok]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  async function runVerify() {
    const key = keyInput.trim();
    if (!key) return;
    setVerifying(true);
    setError(null);
    const ok = await onVerify(key);
    setVerifying(false);
    if (!ok) {
      setError("Invalid API key. Please check and try again.");
    }
  }

  function clearKey() {
    setKeyInput("");
    setError(null);
    onClear();
  }

  const label = modelLabel(model) + (byokVerified ? " (BYOK)" : "");

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Model & preferences"
        className="flex items-center gap-2 rounded-input border border-slate-300 bg-white px-3 py-1.5 text-sm text-ink shadow-sm hover:border-primary hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
      >
        <ModelIcon className="h-4 w-4 flex-none" />
        <span className="font-medium">{label}</span>
        <ChevronDownIcon className="h-4 w-4 flex-none text-muted dark:text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-input border border-slate-200 bg-white py-1 text-sm shadow-float dark:border-slate-700 dark:bg-slate-800">
          <div className="px-1">
            {MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onOpenPreferences();
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-input px-2 py-1.5 text-left text-ink hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <ModelIcon className="h-4 w-4 flex-none" />
                <span className="flex-1">{modelLabel(m.id)}</span>
                {m.id === model && (
                  <span className="text-xs text-primary">Active</span>
                )}
              </button>
            ))}
          </div>

          <div className="my-1 border-t border-slate-200 dark:border-slate-700" />

          <div className="px-1">
            <button
              type="button"
              onClick={() => setByokOpen((v) => !v)}
              className="flex w-full items-center gap-2 rounded-input px-2 py-1.5 text-left text-ink hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <KeyIcon className="h-4 w-4 flex-none text-muted dark:text-slate-400" />
              <span className="flex-1">Bring Your Own Key</span>
              <ChevronDownIcon
                className={
                  "h-4 w-4 flex-none text-muted transition-transform dark:text-slate-400 " +
                  (byokOpen ? "rotate-180" : "")
                }
              />
            </button>

            <div
              className={
                "overflow-hidden transition-all duration-200 " +
                (byokOpen ? "max-h-80 opacity-100" : "max-h-0 opacity-0")
              }
            >
              <div className="px-2 pb-2 pt-1">
                <input
                  type="password"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="Paste your Gemini API key"
                  className="w-full rounded-input border border-slate-300 bg-white px-2 py-1.5 text-xs text-ink outline-none focus:border-primary dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={runVerify}
                  disabled={verifying || !keyInput.trim()}
                  className="mt-2 w-full rounded-input bg-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
                >
                  {verifying ? "Verifying…" : "Verify connection"}
                </button>

                {byokVerified && (
                  <div className="animate-glow mt-2 flex items-center gap-1.5 rounded-full border border-green-300 bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700 dark:border-green-700 dark:bg-green-900/40 dark:text-green-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                    Verified
                  </div>
                )}
                {error && (
                  <p className="mt-2 text-xs text-danger">{error}</p>
                )}

                {byok && (
                  <button
                    type="button"
                    onClick={clearKey}
                    className="mt-2 text-xs text-muted underline hover:text-danger dark:text-slate-400"
                  >
                    Remove key
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
