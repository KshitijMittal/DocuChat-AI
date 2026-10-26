import type { IngestionState } from "../lib/types";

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
      <div className="rounded-card border border-danger/40 bg-danger/10 p-4 text-sm">
        <div className="font-medium text-danger">❌ Processing Failed</div>
        <div className="mt-1 text-muted dark:text-slate-300">
          {state.error ?? "Something went wrong during ingestion."}
        </div>
      </div>
    );
  }

  const isReady = state.status === "done";

  return (
    <div className="rounded-card border border-slate-200 bg-surface p-4 text-sm shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-2 font-medium text-ink dark:text-white">
        {isReady ? "✅ Ready to go!" : "📄 Preparing your document…"}
      </div>
      <ul className="flex flex-col gap-1">
        {STEPS.map((label, i) => {
          const done = isReady || i < state.current;
          const active = !isReady && i === state.current;
          return (
            <li
              key={label}
              className={
                done
                  ? "text-success"
                  : active
                    ? "text-ink dark:text-white"
                    : "text-muted dark:text-slate-500"
              }
            >
              {done ? "✓" : active ? "•" : "○"} {label}
              {active && (
                <span className="caret-blink ml-1 inline-block">▍</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export { STEPS };
