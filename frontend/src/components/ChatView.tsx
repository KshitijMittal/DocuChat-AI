import { useEffect, useRef } from "react";
import type { ChatMessage, Source } from "../lib/types";
import Message from "./Message";

interface Props {
  messages: ChatMessage[];
  thinking: boolean;
  onSourceClick: (source: Source) => void;
}

export default function ChatView({
  messages,
  thinking,
  onSourceClick
}: Props) {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center text-muted dark:text-slate-400">
            <div className="text-lg font-medium text-ink dark:text-white">
              Ask anything about this document.
            </div>
            <p className="mt-1 text-sm">
              Start chatting, or upload a PDF to get cited answers.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <Message key={m.id} message={m} onSourceClick={onSourceClick} />
        ))}

        {thinking && (
          <div className="px-1 text-xs text-muted dark:text-slate-400">
            🔍 Searching sources…
          </div>
        )}

        <div ref={endRef} />
      </div>
    </div>
  );
}
