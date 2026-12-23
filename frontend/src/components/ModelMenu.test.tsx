import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ModelMenu from "./ModelMenu";

const baseProps = {
  reasoning: "Balanced" as const,
  persona: "Friendly" as const,
  hasKey: false,
  onReasoningChange: vi.fn(),
  onPersonaChange: vi.fn(),
  onOpenApiKey: vi.fn()
};

describe("ModelMenu", () => {
  it("shows the fixed model as static text on the trigger", () => {
    render(<ModelMenu {...baseProps} />);

    expect(screen.getByText("gemini-3.5-flash-lite")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /model and answer preferences/i })
    ).toBeInTheDocument();
  });

  it("has no model selector in the menu and offers reasoning, persona and API key", async () => {
    const user = userEvent.setup();
    render(<ModelMenu {...baseProps} />);

    await user.click(
      screen.getByRole("button", { name: /model and answer preferences/i })
    );

    expect(
      screen.getByRole("menuitemradio", { name: /Strict/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitemradio", { name: /Formal/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /API key/i })).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitemradio", { name: /gemini-3\.5-flash-lite/i })
    ).toBeNull();
  });

  it("reports persona, reasoning and API key selections", async () => {
    const user = userEvent.setup();
    const onPersonaChange = vi.fn();
    const onReasoningChange = vi.fn();
    const onOpenApiKey = vi.fn();
    render(
      <ModelMenu
        {...baseProps}
        onPersonaChange={onPersonaChange}
        onReasoningChange={onReasoningChange}
        onOpenApiKey={onOpenApiKey}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /model and answer preferences/i })
    );
    await user.click(screen.getByRole("menuitemradio", { name: /Formal/i }));
    expect(onPersonaChange).toHaveBeenCalledWith("Formal");

    await user.click(
      screen.getByRole("button", { name: /model and answer preferences/i })
    );
    await user.click(screen.getByRole("menuitemradio", { name: /Strict/i }));
    expect(onReasoningChange).toHaveBeenCalledWith("Strict");

    await user.click(
      screen.getByRole("button", { name: /model and answer preferences/i })
    );
    await user.click(screen.getByRole("menuitem", { name: /API key/i }));
    expect(onOpenApiKey).toHaveBeenCalled();
  });
});
