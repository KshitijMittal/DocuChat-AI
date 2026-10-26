import type { Source } from "../lib/types";

interface Props {
  source: Source | null;
  onClose: () => void;
}

export default function SourcePanel({ source, onClose }: Props) {
  if (!source) return null;

  const excerpt =
    source.content.length > 500
      ? source.content.slice(0, 500) + "…"
      : source.content;

  return (
    <aside className="flex h-full w-full flex-col border-l border-slate-200 bg-surface dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <span className="text-sm font-semibold text-ink dark:text-white">
          Source
        </span>
        <button
          onClick={onClose}
          className="rounded-input px-2 py-1 text-sm text-muted hover:bg-slate-100 dark:hover:bg-slate-800"
          title="Close (Esc)"
        >
          ✕
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <div className="text-xs uppercase tracking-wide text-muted dark:text-slate-400">
          {source.filename}
        </div>
        <div className="mt-1 text-sm text-muted dark:text-slate-400">
          Page {source.page_num} · score {source.score.toFixed(2)}
        </div>
        <p className="mt-3 whitespace-pre-wrap text-sm text-ink dark:text-slate-200">
          {excerpt}
        </p>
        <p className="mt-4 text-xs text-muted dark:text-slate-500">
          Jump to source in the original document for the full excerpt.
        </p>
      </div>
    </aside>
  );
}
