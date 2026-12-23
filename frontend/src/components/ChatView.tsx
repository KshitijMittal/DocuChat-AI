import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChatMessage, Source } from "../lib/types";
import Message from "./Message";

interface Props {
  messages: ChatMessage[];
  thinking: boolean;
  freshIds: Set<string>;
  onSourceClick: (source: Source) => void;
}

export default function ChatView({
  messages,
  thinking,
  freshIds,
  onSourceClick
}: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, thinking]);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  const empty = messages.length === 0 && !thinking;

  // Screen-reader status: retrieval, then stream start, then the final answer.
  // Deliberately not per-token — a live region on streaming text is unusable.
  const last = messages[messages.length - 1];
  const streaming = !!last && last.role === "assistant" && !!last.streaming;
  const finalText =
    last && last.role === "assistant" && !last.streaming
      ? last.error || last.content
      : "";
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    if (thinking) setAnnouncement("Retrieving sources");
    else if (streaming) setAnnouncement("Answer streaming");
    else if (finalText) setAnnouncement(`Answer complete. ${finalText}`);
    else setAnnouncement("");
  }, [thinking, streaming, finalText]);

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
        className={`mx-auto w-full max-w-[720px] px-5 py-8 sm:px-6 ${
          empty ? "" : "mt-auto"
        }`}
      >
        {empty ? (
          <div className="flex flex-col items-center py-28 text-center">
            <div className="rule-ticks w-16 opacity-40" aria-hidden="true" />
            <p className="mt-4 text-md text-ink-2">
              Ask anything about this document.
            </p>
            <p className="mt-1 text-xs text-ink-3">
              Answers arrive with page-level footnotes.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {messages.map((m) => (
              <Message
                key={m.id}
                message={m}
                entrance={freshIds.has(m.id)}
                onSourceClick={onSourceClick}
              />
            ))}

            {thinking && (
              <div className="flex items-center gap-2">
                <span className="signal-dot" />
                <span className="label">Retrieving sources</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
