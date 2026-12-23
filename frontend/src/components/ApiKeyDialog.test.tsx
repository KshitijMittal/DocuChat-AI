import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ApiKeyDialog from "./ApiKeyDialog";

function props(overrides: Record<string, unknown> = {}) {
  return {
    open: true,
    onOpenChange: vi.fn(),
    hasKey: false,
    onKeySave: vi.fn(async () => true),
    onKeyClear: vi.fn(),
    ...overrides
  };
}

describe("ApiKeyDialog", () => {
  it("verifies a masked key in a dedicated dialog", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<ApiKeyDialog {...p} />);

    expect(screen.getByRole("dialog", { name: "API key" })).toBeInTheDocument();
    const input = screen.getByLabelText("Gemini API key");
    expect(input).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Show API key" }));
    expect(input).toHaveAttribute("type", "text");

    await user.type(input, "secret-key");
    await user.click(screen.getByRole("button", { name: "Verify" }));

    expect(p.onKeySave).toHaveBeenCalledWith("secret-key");
    expect(await screen.findByText(/key verified and saved/i)).toBeInTheDocument();
  });

  it("shows an error when the key is rejected", async () => {
    const user = userEvent.setup();
    const p = props({ onKeySave: vi.fn(async () => false) });
    render(<ApiKeyDialog {...p} />);

    await user.type(screen.getByLabelText("Gemini API key"), "bad");
    await user.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/rejected/i);
  });

  it("allows removing a stored key", async () => {
    const user = userEvent.setup();
    const p = props({ hasKey: true });
    render(<ApiKeyDialog {...p} />);

    await user.click(
      screen.getByRole("button", { name: /remove stored key/i })
    );
    expect(p.onKeyClear).toHaveBeenCalledTimes(1);
  });
});
