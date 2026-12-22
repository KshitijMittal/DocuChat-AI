import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Composer from "./Composer";

const baseProps = {
  streaming: false,
  usage: null,
  canSend: true,
  model: "gemini-3.6-flash",
  reasoning: "Balanced" as const,
  persona: "Friendly" as const,
  hasKey: false,
  onStop: vi.fn(),
  onUpload: vi.fn(),
  onReasoningChange: vi.fn(),
  onPersonaChange: vi.fn(),
  onOpenSettings: vi.fn()
};

function box(): HTMLTextAreaElement {
  return screen.getByPlaceholderText(
    /ask about your pdf/i
  ) as HTMLTextAreaElement;
}

describe("Composer", () => {
  it("sends trimmed text on Enter and clears the box", () => {
    const onSend = vi.fn();
    render(<Composer {...baseProps} onSend={onSend} />);

    fireEvent.change(box(), { target: { value: "  hello  " } });
    fireEvent.keyDown(box(), { key: "Enter" });

    expect(onSend).toHaveBeenCalledWith("hello");
    expect(box().value).toBe("");
  });

  it("does not send on Shift+Enter", () => {
    const onSend = vi.fn();
    render(<Composer {...baseProps} onSend={onSend} />);

    fireEvent.change(box(), { target: { value: "hello" } });
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });

    expect(onSend).not.toHaveBeenCalled();
  });

  it("disables Send when canSend is false", () => {
    render(<Composer {...baseProps} canSend={false} onSend={vi.fn()} />);

    expect(
      screen.getByRole("button", { name: /send message/i })
    ).toBeDisabled();
  });

  it("shows Stop instead of Send while streaming", () => {
    render(<Composer {...baseProps} streaming onSend={vi.fn()} />);

    expect(
      screen.getByRole("button", { name: /stop generating/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send message/i })).toBeNull();
  });

  it("labels the usage meters with tabular figures", () => {
    render(
      <Composer
        {...baseProps}
        onSend={vi.fn()}
        usage={{
          tpm: 4200,
          rpm: 12,
          rpd: 88,
          tpm_limit: 100000,
          rpm_limit: 60,
          rpd_limit: 1500
        }}
      />
    );

    expect(screen.getByText(/4\.2k\/100k/)).toBeInTheDocument();
  });
});
