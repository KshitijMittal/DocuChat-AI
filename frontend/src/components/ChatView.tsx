import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChatMessage, Source } from "../lib/types";
import { useRotatingStatus } from "../lib/statusPhrases";
import Message, { stripLeadingGreeting } from "./Message";

interface Props {
  conversationId: string;
  messages: ChatMessage[];
  freshIds: Set<string>;
  hasDocuments?: boolean;
  busy?: boolean;
  onSourceClick: (source: Source) => void;
  onEditMessage?: (messageId: string, content: string) => void;
  onRetry?: (messageId: string) => void;
  onFollowupSelect?: (question: string) => void;
}

export default function ChatView({
  conversationId,
  messages,
  freshIds,
  hasDocuments = true,
  busy = false,
  onSourceClick,
  onEditMessage,
  onRetry,
  onFollowupSelect
}: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);

  const last = messages[messages.length - 1];
  const waiting =
    !!last && last.role === "assistant" && !!last.thinking;
  const streaming =
    !!last && last.role === "assistant" && !!last.streaming && !waiting;
  const phrase = useRotatingStatus(conversationId, waiting);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, waiting]);

  // Keep the newest line in view while a reply types out word by word.
  useEffect(() => {
    const el = scrollRef.current;
    const content = contentRef.current;
    if (!el || !content || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (stickRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  const empty = messages.length === 0;

  // Screen-reader status: one stable polite announcement per phase. The
  // rotating visual phrase is aria-hidden, so swaps are never announced.
  const lastError = last?.error ?? "";
  const lastStatus = last?.status ?? "";
  const finalText =
    last &&
    last.role === "assistant" &&
    !last.thinking &&
    !last.streaming &&
    !lastError &&
    lastStatus !== "stopped"
      ? stripLeadingGreeting(last.content)
      : "";
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    if (waiting) setAnnouncement("Waiting for the answer");
    else if (streaming) setAnnouncement("Answer streaming");
    else if (lastError) setAnnouncement(`Answer failed. ${lastError}`);
    else if (lastStatus === "stopped") setAnnouncement("Answer stopped");
    else if (finalText) setAnnouncement(`Answer complete. ${finalText}`);
    else setAnnouncement("");
  }, [waiting, streaming, finalText, lastError, lastStatus]);

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto"
    >
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
      {/* mt-auto docks a short transcript above the composer instead of
          stranding it under the header. It resolves to 0 once content overflows. */}
      <div
        ref={contentRef}
        className={`mx-auto w-full max-w-[720px] px-5 py-8 sm:px-6 ${
          empty ? "" : "mt-auto"
        }`}
      >
        {empty ? (
          <div className="flex flex-col items-center py-28 text-center">
            <div className="rule-ticks w-16 opacity-40" aria-hidden="true" />
            <p className="mt-4 text-md text-ink-2">
              {hasDocuments
                ? "Start with a question about this document."
                : "Upload a PDF to start asking."}
            </p>
            <p className="mt-1 text-xs text-ink-3">
              {hasDocuments
                ? "Replies cite the page they came from."
                : "Documents are bound to the chat they are uploaded in."}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {messages.map((m, i) => {
              if (m.role === "assistant" && m.thinking && !m.content) {
                return (
                  <div
                    key={m.id}
                    className="flex items-center gap-2.5"
                    aria-hidden="true"
                  >
                    <span className="signal-dot" />
                    <span
                      key={phrase}
                      className="status-phrase text-sm font-medium text-ink-2"
                    >
                      {phrase || "Thinking"}
                    </span>
                  </div>
                );
              }
              return (
                <Message
                  key={m.id}
                  message={m}
                  entrance={freshIds.has(m.id)}
                  hasLater={messages.slice(i + 1).some((m) => m.role === "user")}
                  busy={busy}
                  onSourceClick={onSourceClick}
                  onEditMessage={onEditMessage}
                  onRetry={onRetry ? () => onRetry(m.id) : undefined}
                  onFollowupSelect={onFollowupSelect}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
