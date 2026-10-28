import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Composer from "./Composer";

const baseProps = {
  streaming: false,
  usage: null,
  canSend: true,
  onStop: vi.fn(),
  onUpload: vi.fn()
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

    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("shows Stop instead of Send while streaming", () => {
    render(<Composer {...baseProps} streaming onSend={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });
});
