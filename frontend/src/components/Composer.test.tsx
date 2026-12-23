import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Composer from "./Composer";

const baseProps = {
  streaming: false,
  usage: null,
  canSend: true,
  reasoning: "Balanced" as const,
  persona: "Friendly" as const,
  hasKey: false,
  onStop: vi.fn(),
  onUpload: vi.fn(),
  onReasoningChange: vi.fn(),
  onPersonaChange: vi.fn(),
  onOpenApiKey: vi.fn()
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

  it("disables asking until the chat has a document", () => {
    render(
      <Composer
        {...baseProps}
        hasDocuments={false}
        onSend={vi.fn()}
      />
    );

    const ta = screen.getByLabelText(
      /upload a pdf to enable questions/i
    ) as HTMLTextAreaElement;
    expect(ta).toBeDisabled();
    expect(ta.placeholder).toMatch(/upload a pdf/i);
    expect(screen.getByRole("button", { name: /send message/i })).toBeDisabled();
    expect(
      screen.getByText(/attach a pdf to this chat to start asking/i)
    ).toBeInTheDocument();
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

  it("fills each meter in proportion to its real usage", () => {
    render(
      <Composer
        {...baseProps}
        onSend={vi.fn()}
        usage={{
          tpm: 250000,
          rpm: 30,
          rpd: 150,
          tpm_limit: 1000000,
          rpm_limit: 60,
          rpd_limit: 1500
        }}
      />
    );

    const expected: Array<[RegExp, string]> = [
      [/RPM usage/i, "50%"],
      [/TPM usage/i, "25%"],
      [/RPD usage/i, "10%"]
    ];
    for (const [name, width] of expected) {
      const meter = screen.getByRole("progressbar", { name });
      const fill = meter.children[1].firstElementChild;
      expect(fill).toHaveStyle({ width });
    }
  });

  it("fills the meter completely when the quota is exhausted", () => {
    render(
      <Composer
        {...baseProps}
        onSend={vi.fn()}
        usage={{
          tpm: 0,
          rpm: 0,
          rpd: 1500,
          tpm_limit: 1000000,
          rpm_limit: 60,
          rpd_limit: 1500
        }}
      />
    );

    const rpd = screen.getByRole("progressbar", { name: /RPD usage/i });
    expect(rpd).toHaveAttribute("aria-valuenow", "1500");
    expect(rpd).toHaveAttribute(
      "aria-valuetext",
      "1.5k of 1.5k (limit reached)"
    );
    const track = rpd.children[1];
    expect(track.firstElementChild).toHaveStyle({ width: "100%" });
  });
});
