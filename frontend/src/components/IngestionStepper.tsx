import { cn } from "../lib/cn";
import type { IngestionState } from "../lib/types";
import { AlertIcon, CheckIcon, SpinnerIcon } from "./icons";

const STEPS = [
  "Extracting text",
  "Chunking",
  "Generating embeddings",
  "Storing in database",
  "Initialising RAG",
  "Ready"
];

interface Props {
  state: IngestionState;
}

export default function IngestionStepper({ state }: Props) {
  if (state.status === "error") {
    return (
      <div className="flex max-w-[560px] gap-2.5 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2.5">
        <AlertIcon className="mt-px h-4 w-4 flex-none text-danger" />
        <div className="min-w-0">
          <p className="text-xs font-medium text-danger">Processing failed</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-2">
            {state.error ?? "The document could not be indexed."}
          </p>
        </div>
      </div>
    );
  }

  if (state.status === "done") {
    return (
      <div className="flex max-w-[560px] items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2">
        <CheckIcon className="h-3.5 w-3.5 flex-none text-success" />
        <span className="text-xs text-ink">Ready to ask</span>
        <span className="num ml-auto flex-none text-2xs text-ink-3">
          {state.pageCount ?? 0} pp · {state.chunkCount ?? 0} ch
        </span>
      </div>
    );
  }

  const total = STEPS.length;
  const done = Math.min(state.current, total);
  const pct = Math.round((done / total) * 100);

  return (
    <div className="w-full max-w-[560px] overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="label">Ingesting</span>
        <span className="num text-2xs text-ink-2">
          {String(Math.min(state.current + 1, total)).padStart(2, "0")} /{" "}
          {String(total).padStart(2, "0")}
        </span>
      </div>

      <div className="h-px w-full bg-line">
        <div
          className="h-px bg-accent transition-[width] duration-300 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>

      <ul className="p-1">
        {STEPS.map((label, i) => {
          const isDone = i < state.current;
          const isActive = i === state.current;
          return (
            <li
              key={label}
              className="flex items-center gap-2 rounded px-2 py-1.5"
            >
              <span className="flex h-3.5 w-3.5 flex-none items-center justify-center">
                {isDone ? (
                  <CheckIcon className="h-3.5 w-3.5 text-accent-text" />
                ) : isActive ? (
                  <SpinnerIcon className="h-3.5 w-3.5 animate-spin text-ink-2" />
                ) : (
                  <span className="h-[5px] w-[5px] rounded-full border border-line-strong" />
                )}
              </span>
              <span
                className={cn(
                  "text-[12.5px]",
                  isDone
                    ? "text-ink-2"
                    : isActive
                      ? "text-ink"
                      : "text-ink-3"
                )}
              >
                {label}
              </span>
              {isActive && <span className="signal-dot ml-auto" />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export { STEPS };
