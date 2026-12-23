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
      <Message
        message={assistantMessage()}
        entrance={false}
        onSourceClick={() => {}}
      />
    );

    const cite = container.querySelector("sup.cite");
    expect(cite).not.toBeNull();
    expect(cite?.textContent).toBe("[1]");
    // Regression guard: the marker must not leak as literal HTML.
    expect(container.textContent).not.toContain("<sup");
  });

  it("moves trailing punctuation in front of the citation marker", () => {
    const { container } = render(
      <Message
        message={assistantMessage({ content: "It grew [1]." })}
        entrance={false}
        onSourceClick={() => {}}
      />
    );

    expect(
      container.querySelector(".prose-answer")?.textContent?.replace(/\u2060/g, "")
    ).toBe("It grew.[1]");
  });

  it("glues the citation to the preceding word with a word joiner", () => {
    const { container } = render(
      <Message
        message={assistantMessage({
          content: "Revenue rose year on year [1]."
        })}
        entrance={false}
        onSourceClick={() => {}}
      />
    );

    const cite = container.querySelector("sup.cite");
    expect(cite?.previousSibling?.textContent).toMatch(/\.\u2060$/);
  });

  it("renders user messages verbatim", () => {
    render(
      <Message
        message={{ id: "u1", role: "user", content: "what is X?" }}
        entrance={false}
        onSourceClick={() => {}}
      />
    );
    expect(screen.getByText("what is X?")).toBeInTheDocument();
  });

  it("lists sources and reports the clicked one", () => {
    const onSourceClick = vi.fn();
    render(
      <Message
        message={assistantMessage({ sources: [source] })}
        entrance={false}
        onSourceClick={onSourceClick}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /report\.pdf/i }));

    expect(onSourceClick).toHaveBeenCalledWith(source);
  });

  it("shows the source ledger with page and score", () => {
    render(
      <Message
        message={assistantMessage({ sources: [source] })}
        entrance={false}
        onSourceClick={() => {}}
      />
    );

    expect(screen.getByText("p.3")).toBeInTheDocument();
    expect(screen.getByText("0.87")).toBeInTheDocument();
  });
});
