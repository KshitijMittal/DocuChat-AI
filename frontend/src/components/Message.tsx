import { useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "motion/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage, Source } from "../lib/types";
import { cn } from "../lib/cn";
import IngestionStepper from "./IngestionStepper";
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  PencilIcon,
  RetryIcon
} from "./icons";

interface Props {
  message: ChatMessage;
  entrance: boolean;
  onSourceClick: (source: Source) => void;
  /** True when this user message is followed by later turns. */
  hasLater?: boolean;
  busy?: boolean;
  onEditMessage?: (messageId: string, content: string) => void;
  onRetry?: () => void;
  onFollowupSelect?: (question: string) => void;
}

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

// Turn inline [1], [2] … markers into <sup class="cite" data-cite="n"> nodes
// so Message can render them as real interactive citation buttons. Done as a
// tree transform (not raw HTML) so model output can never inject markup.
function rehypeCitations() {
  const split = (value: string): HastNode[] => {
    const out: HastNode[] = [];
    let last = 0;
    for (const match of value.matchAll(/\[(\d+)\]/g)) {
      const at = match.index ?? 0;
      const n = match[1];
      if (at > last) out.push({ type: "text", value: value.slice(last, at) });
      out.push({
        type: "element",
        tagName: "sup",
        properties: { className: ["cite"], dataCite: n },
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

function CiteButton({
  index,
  source,
  onSourceClick
}: {
  index: number;
  source: Source;
  onSourceClick: (source: Source) => void;
}) {
  const [tipOpen, setTipOpen] = useState(false);
  const tip = `${source.filename} · p.${source.page_num}`;

  return (
    <span
      className="cite-wrap"
      onMouseEnter={() => setTipOpen(true)}
      onMouseLeave={() => setTipOpen(false)}
    >
      <button
        type="button"
        className="cite"
        aria-label={`Source ${index}: ${source.filename}, page ${source.page_num}`}
        onFocus={() => setTipOpen(true)}
        onBlur={() => setTipOpen(false)}
        onClick={() => onSourceClick(source)}
      >
        [{index}]
      </button>
      {tipOpen && (
        <span role="tooltip" className="cite-tip">
          {tip}
        </span>
      )}
    </span>
  );
}

const LEADING_GREETING_RE =
  /^\s*(?:hello|hi|hey|hiya|greetings|good\s+(?:morning|afternoon|evening))(?:\s+(?:again|there|everyone|friend|folks))?[\s\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D]*[,!.?\u2026:;\-\u2013\u2014\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D]+[\s\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D,!.?\u2026:;\-\u2013\u2014]*/iu;

export function stripLeadingGreeting(text: string): string {
  const match = LEADING_GREETING_RE.exec(text);
  if (!match) return text;
  return text
    .slice(match[0].length)
    .replace(/^[\s,!.?\u2026:;\-\u2013\u2014\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D]+/u, "");
}

const WORD_REVEAL_MS = 24;
// Survives remounts so switching chats never restarts a message mid-reveal.
const REVEAL_PROGRESS = new Map<string, number>();

export default function Message({
  message,
  entrance,
  onSourceClick,
  hasLater = false,
  busy = false,
  onEditMessage,
  onRetry,
  onFollowupSelect
}: Props) {
  const reduce = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [confirming, setConfirming] = useState(false);

  const hasSources = !!message.sources && message.sources.length > 0;
  const sourceDocCount = new Set(
    (message.sources ?? []).map((s) => s.document_id || s.filename)
  ).size;
  const enterClass = entrance ? "message-enter" : "";
  const body =
    message.role === "assistant"
      ? stripLeadingGreeting(message.content)
      : message.content;
  const words = useMemo(
    () => (message.role === "assistant" ? body.match(/\S+\s*/g) ?? [] : []),
    [message.role, body]
  );
  const [revealCount, setRevealCount] = useState(() => {
    if (message.role !== "assistant" || reduce) return words.length;
    if (message.streaming || entrance) {
      return REVEAL_PROGRESS.get(message.id) ?? 0;
    }
    return words.length;
  });
  const animating =
    message.role === "assistant" &&
    !reduce &&
    (!!message.streaming || (entrance && revealCount < words.length));
  const revealing = animating && revealCount < words.length;
  const displayed = revealing ? words.slice(0, revealCount).join("") : body;

  useEffect(() => {
    if (message.role !== "assistant" || reduce) return;
    if ((!message.streaming && !entrance) || revealCount >= words.length) return;
    const timer = window.setTimeout(
      () => setRevealCount((n) => Math.min(n + 1, words.length)),
      WORD_REVEAL_MS
    );
    return () => window.clearTimeout(timer);
  }, [message.role, message.streaming, entrance, reduce, revealCount, words.length]);

  useEffect(() => {
    if (message.role === "assistant") {
      REVEAL_PROGRESS.set(message.id, revealCount);
    }
  }, [message.role, message.id, revealCount]);

  function copyAnswer() {
    navigator.clipboard
      ?.writeText(body)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch((err) => {
        console.error("Failed to copy answer", err);
      });
  }

  function beginEdit() {
    setDraft(message.content);
    setConfirming(false);
    setEditing(true);
  }

  function commitEdit() {
    const next = draft.trim();
    if (!next || !onEditMessage) return;
    onEditMessage(message.id, next);
    setEditing(false);
    setConfirming(false);
  }

  function requestSave() {
    const next = draft.trim();
    if (!next) return;
    if (hasLater && !confirming) {
      setConfirming(true);
      return;
    }
    commitEdit();
  }

  if (message.role === "user") {
    return (
      <div className={cn("group flex justify-end gap-1.5", enterClass)}>
        {editing ? (
          <div className="w-full max-w-[82%] rounded-2xl border border-line-strong/70 bg-surface p-2.5 shadow-sm">
            <textarea
              autoFocus
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setConfirming(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setEditing(false);
                  setConfirming(false);
                }
              }}
              rows={Math.min(6, Math.max(2, draft.split("\n").length))}
              aria-label="Edit message"
              className="field resize-none leading-relaxed"
            />
            {confirming && hasLater && (
              <div
                role="alert"
                className="mt-2 rounded-xl bg-warning/10 px-2.5 py-2 text-xs leading-relaxed text-ink-2"
              >
                Saving discards this answer and every message after it.
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={commitEdit}
                    className="btn min-h-10 bg-danger px-2.5 text-xs text-white hover:bg-danger/90"
                  >
                    Discard &amp; regenerate
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="btn btn-secondary px-2.5 text-xs"
                  >
                    Keep editing
                  </button>
                </div>
              </div>
            )}
            <div className="mt-2 flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setConfirming(false);
                }}
                className="btn btn-ghost px-2.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={requestSave}
                disabled={!draft.trim()}
                className="btn btn-primary px-3 text-xs"
              >
                Save &amp; regenerate
              </button>
            </div>
          </div>
        ) : (
          <>
            {onEditMessage && !busy && (
              <button
                type="button"
                onClick={beginEdit}
                aria-label="Edit message"
                title="Edit message"
                className="icon-btn row-action h-10 w-10 self-start"
              >
                <PencilIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
            <div className="max-w-[78%] whitespace-pre-wrap rounded-2xl rounded-br-lg bg-surface-2 px-4 py-3 text-[15.5px] leading-relaxed text-ink">
              {message.content}
            </div>
          </>
        )}
      </div>
    );
  }

  const isError = !!message.error;
  const isStopped = message.status === "stopped";

  return (
    <article className={cn("max-w-[68ch]", enterClass)}>
      <div className="mb-2 flex items-center gap-2">
        <span className="label text-ink-2">DocuChat</span>
        {message.streaming && <span className="signal-dot" />}
        {isStopped && <span className="label">Stopped</span>}
        {hasSources && !message.streaming && (
          <span className="label">
            {sourceDocCount} {sourceDocCount === 1 ? "document" : "documents"}
          </span>
        )}
      </div>

      {message.ingestion && <IngestionStepper state={message.ingestion} />}

      {displayed && (
        <div className="prose-answer">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeCitations]}
            components={{
              sup: ({ node, children }) => {
                const props = (node?.properties ?? {}) as Record<
                  string,
                  unknown
                >;
                const raw = props.dataCite;
                const n = Number(Array.isArray(raw) ? raw[0] : raw);
                if (!Number.isFinite(n)) {
                  return <sup>{children}</sup>;
                }
                const source = message.sources?.find((s) => s.index === n);
                if (!source) {
                  return <sup className="cite">[{n}]</sup>;
                }
                return (
                  <CiteButton
                    index={n}
                    source={source}
                    onSourceClick={onSourceClick}
                  />
                );
              }
            }}
          >
            {preProcess(displayed)}
          </ReactMarkdown>
          {(message.streaming || revealing) && (
            <span className="caret" aria-hidden="true" />
          )}
        </div>
      )}

      {isError && (
        <div className="mt-3 rounded-2xl bg-danger/10 px-4 py-3">
          <p className="text-sm leading-relaxed text-danger">{message.error}</p>
          {onRetry && !busy && (
            <button
              type="button"
              onClick={onRetry}
              className="btn btn-secondary mt-2 h-10 px-2.5 text-xs"
            >
              <RetryIcon className="h-3.5 w-3.5" strokeWidth={1.9} />
              Retry
            </button>
          )}
        </div>
      )}

      {isStopped && !message.content && (
        <p className="mt-2 text-xs leading-relaxed text-ink-2">
          Stopped before an answer arrived.
        </p>
      )}

      {!message.streaming &&
        !busy &&
        !revealing &&
        !isError &&
        message.content &&
        !!message.followups?.length &&
        onFollowupSelect && (
          <div className="mt-3.5">
            <div className="flex flex-wrap gap-1.5">
              {message.followups.map((question) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => onFollowupSelect(question)}
                  className="group flex min-h-10 max-w-full items-start gap-1.5 rounded-full border border-line bg-surface px-3.5 py-2 text-left text-[13px] leading-snug text-ink-2 transition-[border-color,background-color,color] duration-200 ease-out hover:border-line-strong hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text/50"
                >
                  <span>{question}</span>
                  <ArrowRightIcon
                    aria-hidden="true"
                    className="mt-0.5 h-3.5 w-3.5 flex-none text-ink-3 transition-[transform,color] duration-200 ease-out group-hover:translate-x-0.5 group-hover:text-accent-text"
                    strokeWidth={1.9}
                  />
                </button>
              ))}
            </div>
          </div>
        )}

      {!message.streaming && !revealing && (message.content || isStopped || isError) && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {message.content && (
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
          )}
          {isStopped && !isError && onRetry && !busy && (
            <button
              type="button"
              onClick={onRetry}
              className="btn btn-ghost gap-1.5 px-2 text-xs"
            >
              <RetryIcon className="h-3.5 w-3.5" strokeWidth={1.9} />
              Retry
            </button>
          )}
        </div>
      )}
    </article>
  );
}
