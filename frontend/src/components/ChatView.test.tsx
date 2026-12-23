import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "../lib/types";
import { resetStatusPhrases } from "../lib/statusPhrases";
import ChatView from "./ChatView";

function renderView(
  messages: ChatMessage[],
  opts: { hasDocuments?: boolean } = {}
) {
  return render(
    <ChatView
      conversationId="c1"
      messages={messages}
      freshIds={new Set()}
      hasDocuments={opts.hasDocuments}
      onSourceClick={vi.fn()}
    />
  );
}

describe("ChatView", () => {
  afterEach(() => {
    vi.useRealTimers();
    resetStatusPhrases();
  });

  it("shows the empty prompt when there are no messages", () => {
    renderView([]);
    expect(
      screen.getByText(/start with a question about this document/i)
    ).toBeInTheDocument();
  });

  it("asks for an upload when the chat has no documents", () => {
    renderView([], { hasDocuments: false });
    expect(screen.getByText(/upload a pdf to start asking/i)).toBeInTheDocument();
  });

  it("rotates a whimsical status phrase during the wait without re-announcing it", () => {
    vi.useFakeTimers();
    const { container } = renderView([
      {
        id: "a1",
        role: "assistant",
        content: "",
        streaming: true,
        thinking: true
      }
    ]);

    const phraseEl = container.querySelector(".status-phrase");
    expect(phraseEl).not.toBeNull();
    const first = phraseEl?.textContent ?? "";
    expect(first.length).toBeGreaterThan(0);
    expect(phraseEl?.closest("[aria-hidden='true']")).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for the answer");

    // The rotating phrase changes while the live region announcement stays put.
    act(() => {
      vi.advanceTimersByTime(2400);
    });
    const second = container.querySelector(".status-phrase")?.textContent ?? "";
    expect(second).not.toBe(first);
    expect(second.length).toBeGreaterThan(0);
    expect(screen.getByRole("status")).toHaveTextContent(/^Waiting for the answer$/);
  });

  it("announces streaming status without repeating tokens", () => {
    const { rerender } = renderView([
      { id: "a1", role: "assistant", content: "Hel", streaming: true }
    ]);
    expect(screen.getByRole("status")).toHaveTextContent("Answer streaming");

    rerender(
      <ChatView
        conversationId="c1"
        messages={[
          {
            id: "a1",
            role: "assistant",
            content: "Hello world",
            streaming: true
          }
        ]}
        freshIds={new Set()}
        onSourceClick={vi.fn()}
      />
    );
    // Token growth while streaming does not change the announcement.
    expect(screen.getByRole("status")).toHaveTextContent(/^Answer streaming$/);
  });

  it("announces the completed answer once streaming ends", () => {
    const { rerender } = renderView([
      { id: "a1", role: "assistant", content: "Hello world", streaming: true }
    ]);

    rerender(
      <ChatView
        conversationId="c1"
        messages={[
          {
            id: "a1",
            role: "assistant",
            content: "Hello world",
            streaming: false
          }
        ]}
        freshIds={new Set()}
        onSourceClick={vi.fn()}
      />
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Answer complete. Hello world"
    );
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });

  it("omits a leading greeting from the completed announcement", () => {
    renderView([
      {
        id: "a1",
        role: "assistant",
        content: "Hello! Based on the report, growth doubled."
      }
    ]);

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(
      "Answer complete. Based on the report, growth doubled."
    );
    expect(status).not.toHaveTextContent(/hello/i);
  });

  it("announces errors and wires Retry to the failed message", async () => {
    const onRetry = vi.fn();
    render(
      <ChatView
        conversationId="c1"
        messages={[
          { id: "u1", role: "user", content: "Hi" },
          {
            id: "a1",
            role: "assistant",
            content: "",
            status: "error",
            error: "Quota reached"
          }
        ]}
        freshIds={new Set()}
        onRetry={onRetry}
        onSourceClick={vi.fn()}
      />
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Answer failed. Quota reached"
    );
    screen.getByRole("button", { name: /retry/i }).click();
    await waitFor(() => expect(onRetry).toHaveBeenCalledWith("a1"));
  });

  it("announces stopped turns and offers Retry", () => {
    render(
      <ChatView
        conversationId="c1"
        messages={[
          { id: "u1", role: "user", content: "Hi" },
          {
            id: "a1",
            role: "assistant",
            content: "",
            status: "stopped"
          }
        ]}
        freshIds={new Set()}
        onRetry={vi.fn()}
        onSourceClick={vi.fn()}
      />
    );

    expect(screen.getByRole("status")).toHaveTextContent("Answer stopped");
    expect(
      screen.getByText(/stopped before an answer arrived/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });
});
