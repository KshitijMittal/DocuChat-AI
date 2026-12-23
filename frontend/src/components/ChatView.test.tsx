import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "../lib/types";
import ChatView from "./ChatView";

function renderView(messages: ChatMessage[], thinking = false) {
  return render(
    <ChatView
      messages={messages}
      thinking={thinking}
      freshIds={new Set()}
      onSourceClick={vi.fn()}
    />
  );
}

describe("ChatView", () => {
  it("shows the empty prompt when there are no messages", () => {
    renderView([]);
    expect(screen.getByText(/ask anything about this document/i)).toBeInTheDocument();
  });

  it("announces retrieval in a polite live region", () => {
    renderView([], true);

    expect(
      screen.getByText("Retrieving sources", { selector: "span.label" })
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Retrieving sources");
  });

  it("announces streaming status without repeating tokens", () => {
    const { rerender } = renderView(
      [{ id: "a1", role: "assistant", content: "Hel", streaming: true }]
    );
    expect(screen.getByRole("status")).toHaveTextContent("Answer streaming");

    rerender(
      <ChatView
        messages={[
          { id: "a1", role: "assistant", content: "Hello world", streaming: true }
        ]}
        thinking={false}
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
        messages={[
          { id: "a1", role: "assistant", content: "Hello world", streaming: false }
        ]}
        thinking={false}
        freshIds={new Set()}
        onSourceClick={vi.fn()}
      />
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Answer complete. Hello world"
    );
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });
});
