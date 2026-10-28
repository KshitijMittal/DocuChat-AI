import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChatMessage, Source } from "../lib/types";
import Message from "./Message";

const source: Source = {
  index: 1,
  filename: "report.pdf",
  page_num: 3,
  score: 0.87,
  content: "chunk text"
};

function assistantMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return { id: "m1", role: "assistant", content: "Hello [1]", ...overrides };
}

describe("Message", () => {
  it("renders citation markers as superscript elements", () => {
    const { container } = render(
      <Message message={assistantMessage()} onSourceClick={() => {}} />
    );

    const cite = container.querySelector("sup.cite");
    expect(cite).not.toBeNull();
    expect(cite?.textContent).toBe("[1]");
    // Regression guard: the marker must not leak as literal HTML.
    expect(container.textContent).not.toContain("<sup");
  });

  it("renders user messages verbatim", () => {
    render(
      <Message
        message={{ id: "u1", role: "user", content: "what is X?" }}
        onSourceClick={() => {}}
      />
    );
    expect(screen.getByText("what is X?")).toBeInTheDocument();
  });

  it("reveals sources and reports the clicked one", () => {
    const onSourceClick = vi.fn();
    render(
      <Message
        message={assistantMessage({ sources: [source] })}
        onSourceClick={onSourceClick}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /show sources \(1\)/i }));
    fireEvent.click(screen.getByRole("button", { name: /report\.pdf/i }));

    expect(onSourceClick).toHaveBeenCalledWith(source);
  });
});
