import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { motion, useReducedMotion } from "motion/react";
import type { ChatMessage, Source } from "../lib/types";
import { cn } from "../lib/cn";
import IngestionStepper from "./IngestionStepper";
import { CheckIcon, CopyIcon } from "./icons";

interface Props {
  message: ChatMessage;
  entrance: boolean;
  onSourceClick: (source: Source) => void;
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

// Normalise citation markers so they read as footnotes rather than stray chips:
// "text [1]." → "text.[1]" and "[1], [2]." → ".[1][2]".
function preProcess(content: string): string {
  return content
    .replace(/\],\s*\[/g, "] [")
    .replace(/(\s*\[\d+\])+\s*([.,;:!?])/g, (_m, run: string, punct: string) =>
      punct + run.replace(/\s+/g, "")
    )
    .replace(/\s+\[(\d+)\]/g, "[$1]")
    // Word joiner binds the marker to the preceding word so narrow lines
    // never orphan a citation at the start of the next line.
    .replace(/\[(\d+)\]/g, "\u2060[$1]");
}

export default function Message({ message, entrance, onSourceClick }: Props) {
  const [copied, setCopied] = useState(false);
  const reduce = useReducedMotion();
  const hasSources = !!message.sources && message.sources.length > 0;

  const enter =
    entrance && !reduce
      ? { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 } }
      : { initial: false as const, animate: { opacity: 1, y: 0 } };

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

  if (message.role === "user") {
    return (
      <motion.div
        className="flex justify-end"
        initial={enter.initial}
        animate={enter.animate}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="max-w-[78%] whitespace-pre-wrap rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-ink">
          {message.content}
        </div>
      </motion.div>
    );
  }

  return (
    <motion.article
      className="max-w-[68ch]"
      initial={enter.initial}
      animate={enter.animate}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="label text-ink-2">DocuChat</span>
        {message.streaming && <span className="signal-dot" />}
        {hasSources && !message.streaming && (
          <span className="label">
            {message.sources?.length}{" "}
            {message.sources?.length === 1 ? "source" : "sources"}
          </span>
        )}
      </div>

      {message.ingestion && <IngestionStepper state={message.ingestion} />}

      {message.content && (
        <div className="prose-answer">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeCitations]}
          >
            {preProcess(message.content)}
          </ReactMarkdown>
          {message.streaming && <span className="caret" aria-hidden="true" />}
        </div>
      )}

      {message.error && (
        <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2.5">
          <p className="text-xs leading-relaxed text-danger">{message.error}</p>
        </div>
      )}

      {hasSources && (
        <div className="mt-3 overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
            <span className="label">Sources</span>
            <span className="label">page · score</span>
          </div>
          {message.sources?.map((s) => (
            <button
              key={s.index}
              type="button"
              onClick={() => onSourceClick(s)}
              className="flex min-h-10 w-full items-center gap-3 border-b border-line px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-surface-2"
            >
              <span className="num w-6 flex-none text-2xs text-accent-text">
                [{s.index}]
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-ink">
                {s.filename}
              </span>
              <span className="num flex-none text-2xs text-ink-3">
                p.{s.page_num}
              </span>
              <span className="num w-8 flex-none text-right text-2xs text-ink-2">
                {s.score.toFixed(2)}
              </span>
            </button>
          ))}
        </div>
      )}

      {!message.streaming && message.content && (
        <div className="mt-2 flex items-center gap-1">
          <button
            type="button"
            onClick={copyAnswer}
            className={cn(
              "btn btn-ghost gap-1.5 px-2 text-xs",
              copied && "text-accent-text"
            )}
          >
            {copied ? (
              <CheckIcon className="h-3.5 w-3.5" />
            ) : (
              <CopyIcon className="h-3.5 w-3.5" />
            )}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
    </motion.article>
  );
}
