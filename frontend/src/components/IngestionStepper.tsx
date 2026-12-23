import type { IngestionState } from "../lib/types";
import { AlertIcon, CheckIcon } from "./icons";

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
      <div className="flex max-w-[560px] items-start gap-2.5 border-l-2 border-danger pl-3">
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

  const done = state.status === "done";
  const total = STEPS.length;
  const current = done
    ? total - 1
    : Math.min(Math.max(state.current, 0), total - 1);
  const pct = done ? 100 : Math.round((current / (total - 1)) * 100);
  const complete = done || pct >= 100;
  const label = done ? "Ready to ask" : STEPS[current];

  return (
    <div
      className="w-full max-w-[560px]"
      role="group"
      aria-label="Document ingestion progress"
    >
      <div className="flex items-center gap-2.5">
        {done ? (
          <span
            aria-hidden="true"
            className="flex h-5 w-5 flex-none items-center justify-center text-success"
          >
            <CheckIcon className="h-4 w-4" strokeWidth={2} />
          </span>
        ) : (
          <span
            aria-hidden="true"
            className="relative flex h-5 w-5 flex-none items-center justify-center"
          >
            <span className="absolute h-4 w-4 rounded-full bg-accent/20 motion-safe:animate-ping" />
            <span className="relative h-2 w-2 rounded-full bg-accent-text" />
          </span>
        )}
        <span
          aria-live="polite"
          className="text-sm font-medium leading-tight text-ink"
        >
          {label}
        </span>
        {done ? (
          <span className="num ml-auto flex-none text-2xs text-ink-3">
            {state.pageCount ?? 0} pp · {state.chunkCount ?? 0} ch
          </span>
        ) : (
          <span className="num ml-auto flex-none text-2xs text-ink-3">
            {String(current + 1).padStart(2, "0")} /{" "}
            {String(total).padStart(2, "0")}
          </span>
        )}
      </div>

      <div className="relative mt-2.5">
        <div
          role="progressbar"
          aria-label="Upload progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={
            done ? "Upload complete" : `${label}, ${pct}%`
          }
          className="h-1.5 w-full overflow-hidden rounded-full bg-ink/10"
        >
          <div
            className="h-full rounded-full bg-accent-text transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{ width: `${Math.max(pct, 4)}%` }}
          />
        </div>
        {complete && (
          <span
            aria-hidden="true"
            className="tick-pop absolute right-0 top-1/2 flex h-[18px] w-[18px] -translate-y-1/2 items-center justify-center rounded-full bg-canvas text-success shadow-[0_0_0_1px_rgb(var(--success)/0.3)]"
          >
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="h-3.5 w-3.5"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path
                className="tick-draw"
                d="M4.5 10.5l3.7 3.7L15.5 6.5"
                pathLength={1}
              />
            </svg>
          </span>
        )}
      </div>
    </div>
  );
}

export { STEPS };
