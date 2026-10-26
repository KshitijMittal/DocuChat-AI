import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import type { ChatMessage, Source } from "../lib/types";
import IngestionStepper from "./IngestionStepper";

interface Props {
  message: ChatMessage;
  onSourceClick: (source: Source) => void;
}

function formatScore(score: number): string {
  return score.toFixed(2);
}

// Turn inline [1], [2] … markers into small superscript spans so they read as
// footnotes rather than body text. Also drop the commas some models place
// between adjacent citation markers (e.g. "[1], [2]" → "[1] [2]").
function preProcess(content: string): string {
  return content
    .replace(/\],\s*\[/g, "] [")
    .replace(/\[(\d+)\]/g, '<sup class="cite">[$1]</sup>');
}

export default function Message({ message, onSourceClick }: Props) {
  const [showSources, setShowSources] = useState(false);
  const [copied, setCopied] = useState(false);

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-card bg-primary px-4 py-2 text-white">
          {message.content}
        </div>
      </div>
    );
  }

  function copyAnswer() {
    navigator.clipboard
      ?.writeText(message.content)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {
        /* ignore */
      });
  }

  const hasSources = !!message.sources && message.sources.length > 0;

  return (
    <div className="flex gap-3">
      <div className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">
        DC
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="text-xs font-medium text-muted dark:text-slate-400">
          DocuChat
        </div>

        {message.ingestion && <IngestionStepper state={message.ingestion} />}

        {message.content && (
          <div className="rounded-card bg-surface px-4 py-2 text-ink shadow-sm dark:bg-slate-900 dark:text-slate-100">
            <div className="markdown">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeRaw]}
              >
                {preProcess(message.content)}
              </ReactMarkdown>
            </div>
            {message.streaming && (
              <span className="caret-blink ml-0.5 inline-block">▍</span>
            )}
          </div>
        )}

        {message.error && (
          <div className="rounded-input border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
            {message.error}
          </div>
        )}

        {!message.streaming && (message.content || hasSources) && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyAnswer}
              className="rounded-input border border-slate-200 bg-white px-2.5 py-1 text-xs text-muted hover:border-primary hover:text-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {copied ? "✓ Copied" : "📋 Copy"}
            </button>
            {hasSources && (
              <button
                type="button"
                onClick={() => setShowSources((v) => !v)}
                className="rounded-input border border-slate-200 bg-white px-2.5 py-1 text-xs text-muted hover:border-primary hover:text-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {showSources
                  ? "Hide sources"
                  : `Show sources (${message.sources?.length})`}
              </button>
            )}
          </div>
        )}

        {showSources && hasSources && (
          <div className="flex flex-wrap gap-2">
            {message.sources?.map((s) => (
              <button
                key={s.index}
                onClick={() => onSourceClick(s)}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-muted hover:border-primary hover:text-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                📄 {s.filename} — p. {s.page_num} (score: {formatScore(s.score)})
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
