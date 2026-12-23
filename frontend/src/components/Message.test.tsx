import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ChatMessage, Source } from "../lib/types";
import Message from "./Message";

const source: Source = {
  index: 1,
  document_id: "d1",
  filename: "report.pdf",
  page_num: 3,
  score: 0.87,
  content: "chunk text"
};

const secondSource: Source = {
  index: 2,
  document_id: "d2",
  filename: "appendix.pdf",
  page_num: 9,
  score: 0.72,
  content: "other chunk"
};

function assistantMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return { id: "m1", role: "assistant", content: "Hello [1]", ...overrides };
}

describe("Message", () => {
  it("renders citation markers as interactive buttons", () => {
    const onSourceClick = vi.fn();
    const { container } = render(
      <Message
        message={assistantMessage({ sources: [source] })}
        entrance={false}
        onSourceClick={onSourceClick}
      />
    );

    const cite = screen.getByRole("button", {
      name: /Source 1: report\.pdf, page 3/i
    });
    expect(cite.tagName).toBe("BUTTON");
    expect(cite.textContent).toBe("[1]");
    // Regression guard: the marker must not leak as literal HTML.
    expect(container.textContent).not.toContain("<sup");

    fireEvent.click(cite);
    expect(onSourceClick).toHaveBeenCalledWith(source);
  });

  it("shows filename and page on citation hover and focus", () => {
    render(
      <Message
        message={assistantMessage({
          content: "Hello [1]",
          sources: [source, secondSource]
        })}
        entrance={false}
        onSourceClick={() => {}}
      />
    );

    const cite = screen.getByRole("button", { name: /Source 1/i });
    fireEvent.mouseEnter(cite.parentElement!);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("report.pdf · p.3");
    fireEvent.mouseLeave(cite.parentElement!);
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.focus(cite);
    expect(screen.getByRole("tooltip")).toHaveTextContent("report.pdf · p.3");
    fireEvent.blur(cite);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("shows filename and page even when only one document is cited", () => {
    render(
      <Message
        message={assistantMessage({ sources: [source] })}
        entrance={false}
        onSourceClick={() => {}}
      />
    );
    const cite = screen.getByRole("button", { name: /Source 1/i });
    fireEvent.focus(cite);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      /^report\.pdf · p\.3$/
    );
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
          content: "Revenue rose year on year [1].",
          sources: [source]
        })}
        entrance={false}
        onSourceClick={() => {}}
      />
    );

    const wrap = container.querySelector(".cite-wrap");
    expect(wrap?.previousSibling?.textContent).toMatch(/\.\u2060$/);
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

  it("lets the user edit a message inline and warns before discarding later turns", async () => {
    const user = userEvent.setup();
    const onEditMessage = vi.fn();
    render(
      <Message
        message={{ id: "u1", role: "user", content: "what is X?" }}
        entrance={false}
        onSourceClick={() => {}}
        hasLater
        onEditMessage={onEditMessage}
      />
    );

    await user.click(screen.getByRole("button", { name: "Edit message" }));
    const input = screen.getByLabelText("Edit message");
    await user.clear(input);
    await user.type(input, "what is Y?");
    await user.click(
      screen.getByRole("button", { name: /save & regenerate/i })
    );

    expect(onEditMessage).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/saving discards/i);
    await user.click(
      screen.getByRole("button", { name: /discard & regenerate/i })
    );
    expect(onEditMessage).toHaveBeenCalledWith("u1", "what is Y?");
  });

  it("saves without a warning when the message is the latest turn", async () => {
    const user = userEvent.setup();
    const onEditMessage = vi.fn();
    render(
      <Message
        message={{ id: "u1", role: "user", content: "old" }}
        entrance={false}
        onSourceClick={() => {}}
        onEditMessage={onEditMessage}
      />
    );

    await user.click(screen.getByRole("button", { name: "Edit message" }));
    const input = screen.getByLabelText("Edit message");
    await user.clear(input);
    await user.type(input, "new");
    await user.click(
      screen.getByRole("button", { name: /save & regenerate/i })
    );
    expect(onEditMessage).toHaveBeenCalledWith("u1", "new");
  });

  it("omits the grouped Sources table while keeping citations interactive", () => {
    const onSourceClick = vi.fn();
    const pageTwo: Source = {
      ...source,
      index: 2,
      page_num: 7,
      score: 0.61,
      content: "other chunk from same doc"
    };
    const { container } = render(
      <Message
        message={assistantMessage({
          content: "Hello [1][2][3]",
          sources: [source, pageTwo, { ...secondSource, index: 3 }]
        })}
        entrance={false}
        onSourceClick={onSourceClick}
      />
    );

    expect(container.querySelector("table")).toBeNull();
    expect(screen.queryByText(/^sources$/i)).toBeNull();
    const cites = screen.getAllByRole("button", { name: /^Source / });
    expect(cites).toHaveLength(3);
    expect(cites[0]).toHaveTextContent("[1]");
    fireEvent.click(cites[0]);
    expect(onSourceClick).toHaveBeenCalledWith(source);
  });

  it("renders follow-up chips that ask the question when clicked", async () => {
    const user = userEvent.setup();
    const onFollowupSelect = vi.fn();
    render(
      <Message
        message={assistantMessage({
          content: "It opens with the summary.",
          followups: [
            "Which pages cover the method?",
            "How does the report measure growth?"
          ]
        })}
        entrance={false}
        onSourceClick={() => {}}
        onFollowupSelect={onFollowupSelect}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /which pages cover the method/i })
    );
    expect(onFollowupSelect).toHaveBeenCalledWith(
      "Which pages cover the method?"
    );
    expect(screen.queryByText(/suggested follow-ups/i)).toBeNull();
  });

  it("strips a leading greeting from assistant answers", () => {
    const { container } = render(
      <Message
        message={assistantMessage({
          content: "Hello! Based on the report, growth doubled."
        })}
        entrance={false}
        onSourceClick={() => {}}
      />
    );

    expect(container.textContent).toContain(
      "Based on the report, growth doubled."
    );
    expect(container.textContent?.toLowerCase()).not.toContain("hello");
  });

  it("reveals a fresh assistant reply word by word and then shows follow-ups", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(
        <Message
          message={assistantMessage({
            id: "reveal-word-test",
            content: "One two three",
            followups: ["What about four?"]
          })}
          entrance
          onSourceClick={() => {}}
          onFollowupSelect={() => {}}
        />
      );
      const prose = () => container.querySelector(".prose-answer")?.textContent;
      expect(prose()).toBeUndefined();
      expect(screen.queryByRole("button", { name: /what about four/i })).toBeNull();

      act(() => {
        vi.advanceTimersByTime(24);
      });
      expect(prose()).toBe("One");
      expect(screen.queryByRole("button", { name: /what about four/i })).toBeNull();

      act(() => {
        vi.advanceTimersByTime(24);
      });
      expect(prose()).toBe("One two");
      expect(screen.queryByRole("button", { name: /what about four/i })).toBeNull();

      act(() => {
        vi.advanceTimersByTime(24);
      });
      expect(prose()).toBe("One two three");
      expect(
        screen.getByRole("button", { name: /what about four/i })
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows restored replies in full without typing", () => {
    const { container } = render(
      <Message
        message={assistantMessage({
          id: "restored-word-test",
          content: "One two three"
        })}
        entrance={false}
        onSourceClick={() => {}}
      />
    );
    expect(container.querySelector(".prose-answer")?.textContent).toBe(
      "One two three"
    );
  });

  it("hides follow-up chips while streaming or busy", () => {
    const { rerender } = render(
      <Message
        message={assistantMessage({
          content: "Partial",
          streaming: true,
          followups: ["What about page 2?"]
        })}
        entrance={false}
        onSourceClick={() => {}}
        onFollowupSelect={() => {}}
      />
    );
    expect(
      screen.queryByRole("button", { name: /what about page 2/i })
    ).toBeNull();

    rerender(
      <Message
        message={assistantMessage({
          content: "Done",
          followups: ["What about page 2?"]
        })}
        entrance={false}
        busy
        onSourceClick={() => {}}
        onFollowupSelect={() => {}}
      />
    );
    expect(
      screen.queryByRole("button", { name: /what about page 2/i })
    ).toBeNull();
  });

  it("shows error state with Retry and stopped state", () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <Message
        message={assistantMessage({
          content: "",
          status: "error",
          error: "Quota reached"
        })}
        entrance={false}
        onSourceClick={() => {}}
        onRetry={onRetry}
      />
    );
    expect(screen.getByText("Quota reached")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <Message
        message={assistantMessage({
          content: "",
          status: "stopped"
        })}
        entrance={false}
        onSourceClick={() => {}}
        onRetry={onRetry}
      />
    );
    expect(screen.getByText("Stopped")).toBeInTheDocument();
    expect(
      screen.getByText(/stopped before an answer arrived/i)
    ).toBeInTheDocument();
  });
});
