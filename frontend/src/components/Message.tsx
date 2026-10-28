import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage, Source } from "../lib/types";
import IngestionStepper from "./IngestionStepper";

interface Props {
  message: ChatMessage;
  onSourceClick: (source: Source) => void;
}

function formatScore(score: number): string {
  return score.toFixed(2);
}

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

// Turn inline [1], [2] … markers into <sup class="cite"> nodes so they read as
// footnotes. Done as a tree transform (not raw HTML) so model output can never
// inject markup.
function rehypeCitations() {
  const split = (value: string): HastNode[] => {
    const out: HastNode[] = [];
    let last = 0;
    for (const match of value.matchAll(/\[(\d+)\]/g)) {
      const at = match.index ?? 0;
      if (at > last) out.push({ type: "text", value: value.slice(last, at) });
      out.push({
        type: "element",
        tagName: "sup",
        properties: { className: ["cite"] },
        children: [{ type: "text", value: match[0] }]
      });
      last = at + match[0].length;
    }
    if (last < value.length) out.push({ type: "text", value: value.slice(last) });
    return out;
  };

  const walk = (node: HastNode) => {
    if (!node.children) return;
    node.children = node.children.flatMap((child) => {
      if (child.type === "text" && child.value && /\[\d+\]/.test(child.value)) {
        return split(child.value);
      }
      walk(child);
      return [child];
    });
  };

  return (tree: HastNode) => walk(tree);
}

// Drop the commas some models put between adjacent markers: "[1], [2]" → "[1] [2]".
function preProcess(content: string): string {
  return content.replace(/\],\s*\[/g, "] [");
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
                rehypePlugins={[rehypeCitations]}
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
