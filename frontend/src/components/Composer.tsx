import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent
} from "react";
import type { Usage } from "../lib/types";
import { PaperclipIcon } from "./icons";

interface Props {
  streaming: boolean;
  usage: Usage | null;
  canSend: boolean;
  onSend: (message: string) => void;
  onStop: () => void;
  onUpload: (file: File) => void;
}

function fmt(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function Meter({ label, value, limit }: { label: string; value: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((value / limit) * 100)) : 0;
  const color =
    pct > 85 ? "bg-danger" : pct > 60 ? "bg-warning" : "bg-success";
  return (
    <div className="flex items-center gap-1.5 overflow-hidden text-[11px] text-muted dark:text-slate-400">
      <span className="w-7 flex-none">{label}</span>
      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-14 flex-none truncate text-right tabular-nums">
        {fmt(value)}/{fmt(limit)}
      </span>
    </div>
  );
}

export default function Composer({
  streaming,
  usage,
  canSend,
  onSend,
  onStop,
  onUpload
}: Props) {
  const [text, setText] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  function autoGrow() {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 220) + "px";
  }

  useEffect(() => {
    autoGrow();
  }, [text]);

  function submit() {
    const value = text.trim();
    if (!value || streaming || !canSend) return;
    onSend(value);
    setText("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  function onFormEvent(e: FormEvent) {
    e.preventDefault();
  }

  return (
    <form
      onSubmit={onFormEvent}
      className="border-t border-slate-200 bg-surface p-3 dark:border-slate-800 dark:bg-slate-900"
    >
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUpload(f);
          e.target.value = "";
        }}
      />

      {usage && (
        <div className="mb-2 grid grid-cols-3 gap-3">
          <Meter label="RPM" value={usage.rpm} limit={usage.rpm_limit} />
          <Meter label="TPM" value={usage.tpm} limit={usage.tpm_limit} />
          <Meter label="RPD" value={usage.rpd} limit={usage.rpd_limit} />
        </div>
      )}

      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          title="Attach PDF"
          className="flex h-10 w-10 flex-none items-center justify-center rounded-input border border-slate-300 text-muted hover:border-primary hover:text-primary dark:border-slate-700"
        >
          <PaperclipIcon className="h-[18px] w-[18px]" />
        </button>
        <textarea
          ref={taRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          disabled={streaming || !canSend}
          placeholder="Ask about your PDF…"
          className="min-h-[40px] max-h-[220px] flex-1 resize-none overflow-y-auto rounded-input border border-slate-300 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-primary disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
        {streaming ? (
          <button
            type="button"
            onClick={onStop}
            className="h-10 flex-none rounded-input bg-danger px-4 text-sm font-medium text-white hover:bg-red-700"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={!text.trim() || !canSend}
            className="h-10 flex-none rounded-input bg-primary px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            Send
          </button>
        )}
      </div>
    </form>
  );
}
