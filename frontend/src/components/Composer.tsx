import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent
} from "react";
import type { Persona, Reasoning, Usage } from "../lib/types";
import { cn } from "../lib/cn";
import ModelMenu from "./ModelMenu";
import { PaperclipIcon, SendIcon, StopIcon } from "./icons";

interface Props {
  streaming: boolean;
  usage: Usage | null;
  canSend: boolean;
  model: string;
  reasoning: Reasoning;
  persona: Persona;
  hasKey: boolean;
  onSend: (message: string) => void;
  onStop: () => void;
  onUpload: (file: File) => void;
  onReasoningChange: (value: Reasoning) => void;
  onPersonaChange: (value: Persona) => void;
  onOpenSettings: () => void;
}

function fmt(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function Meter({
  label,
  value,
  limit
}: {
  label: string;
  value: number;
  limit: number;
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((value / limit) * 100)) : 0;
  const tone = pct > 90 ? "bg-danger" : pct > 70 ? "bg-warning" : "bg-accent";
  return (
    <span className="flex items-center gap-1.5">
      <span className="num text-2xs uppercase tracking-[0.06em] text-ink-3">
        {label}
      </span>
      <span className="h-[3px] w-6 overflow-hidden rounded-full bg-surface-3">
        <span
          className={cn("block h-full rounded-full", tone)}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className="num text-2xs text-ink-3">
        {fmt(value)}/{fmt(limit)}
      </span>
    </span>
  );
}

export default function Composer({
  streaming,
  usage,
  canSend,
  model,
  reasoning,
  persona,
  hasKey,
  onSend,
  onStop,
  onUpload,
  onReasoningChange,
  onPersonaChange,
  onOpenSettings
}: Props) {
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 220) + "px";
  }, [text]);

  // "/" focuses the composer, unless the user is already typing somewhere.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        el?.isContentEditable ||
        el?.closest("[role='dialog']")
      ) {
        return;
      }
      e.preventDefault();
      taRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

  return (
    <div className="flex-none border-t border-line bg-canvas pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
      <form
        onSubmit={(e) => e.preventDefault()}
        className="mx-auto w-full max-w-[720px] px-5 sm:px-6"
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

        <div
          className={cn(
            "relative overflow-hidden rounded-xl border bg-surface shadow-raised transition-colors duration-150",
            focused ? "border-line-strong" : "border-line"
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-x-0 bottom-0 h-[2px] origin-left bg-accent transition-transform duration-200 ease-out",
              focused ? "scale-x-100" : "scale-x-0"
            )}
          />

          <textarea
            ref={taRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            rows={1}
            disabled={streaming || !canSend}
            placeholder="Ask about your PDF…"
            aria-label="Ask about your PDF"
            className="block max-h-[220px] min-h-[48px] w-full resize-none overflow-y-auto bg-transparent px-3.5 pb-1 pt-3 text-md leading-relaxed text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none disabled:opacity-60"
          />

          <div className="flex items-center gap-0.5 px-2 pb-1.5">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={streaming}
              title="Attach a PDF"
              aria-label="Attach a PDF"
              className="icon-btn h-10 w-10 disabled:opacity-40"
            >
              <PaperclipIcon className="h-[17px] w-[17px]" strokeWidth={1.75} />
            </button>

            <ModelMenu
              model={model}
              reasoning={reasoning}
              persona={persona}
              hasKey={hasKey}
              onReasoningChange={onReasoningChange}
              onPersonaChange={onPersonaChange}
              onOpenSettings={onOpenSettings}
            />

            <div className="ml-auto flex items-center gap-1.5">
              {streaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generating"
                  className="flex h-10 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs text-danger transition-colors hover:border-danger/50 hover:bg-danger/10"
                >
                  <StopIcon className="h-3 w-3 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submit}
                  disabled={!text.trim() || !canSend}
                  aria-label="Send message"
                  className="flex h-10 w-10 items-center justify-center rounded-md bg-accent text-accent-ink transition-colors hover:bg-accent/85 disabled:opacity-40"
                >
                  <SendIcon className="h-4 w-4" strokeWidth={2.25} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <p className="hidden text-2xs text-ink-3 sm:block">
            Enter to send · Shift+Enter for a new line
          </p>
          {usage && (
            <div className="flex flex-wrap items-center gap-3">
              <Meter label="rpm" value={usage.rpm} limit={usage.rpm_limit} />
              <Meter label="tpm" value={usage.tpm} limit={usage.tpm_limit} />
              <Meter label="rpd" value={usage.rpd} limit={usage.rpd_limit} />
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
