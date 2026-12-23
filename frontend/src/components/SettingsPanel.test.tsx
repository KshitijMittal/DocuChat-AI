import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import SettingsPanel from "./SettingsPanel";

function props(overrides: Record<string, unknown> = {}) {
  return {
    open: true,
    onClose: vi.fn(),
    email: "ada@example.com",
    name: "Ada",
    hasKey: false,
    theme: "dark" as const,
    onThemeChange: vi.fn(),
    onNameSave: vi.fn(),
    onKeySave: vi.fn(async () => true),
    onKeyClear: vi.fn(),
    onLogout: vi.fn(),
    ...overrides
  };
}

describe("SettingsPanel", () => {
  it("offers profile, appearance and API key without a central document library", () => {
    render(<SettingsPanel {...props()} />);

    expect(screen.getByLabelText("Display name")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Light" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dark" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.queryByText(/document library/i)).toBeNull();
    expect(screen.queryByText(/report\.pdf/i)).toBeNull();
  });

  it("switches the theme", async () => {
    const user = userEvent.setup();
    const p = props({ theme: "dark" });
    render(<SettingsPanel {...p} />);

    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await user.click(screen.getByRole("button", { name: "Light" }));
    expect(p.onThemeChange).toHaveBeenCalledWith("light");
  });

  it("switches the theme by dragging the pill to the other side", () => {
    const p = props({ theme: "light" });
    render(<SettingsPanel {...p} />);
    const group = screen.getByRole("group", { name: "Theme" });
    group.getBoundingClientRect = () =>
      ({ left: 0, width: 200, top: 0, height: 44 }) as DOMRect;

    const pointer = (type: string, x: number) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        button: 0,
        clientX: x
      });
      Object.defineProperty(event, "pointerId", { value: 1 });
      Object.defineProperty(event, "pointerType", { value: "mouse" });
      return event;
    };
    fireEvent(group, pointer("pointerdown", 30));
    fireEvent(window, pointer("pointermove", 160));
    fireEvent(window, pointer("pointerup", 160));

    expect(p.onThemeChange).toHaveBeenCalledWith("dark");
  });

  it("saves the display name on blur", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<SettingsPanel {...p} />);

    const input = screen.getByLabelText("Display name");
    await user.clear(input);
    await user.type(input, "Grace");
    await user.tab();

    expect(p.onNameSave).toHaveBeenCalledWith("Grace");
  });

  it("verifies an API key and can reveal or hide it", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<SettingsPanel {...p} />);

    const input = screen.getByLabelText("Gemini API key");
    expect(input).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Show API key" }));
    expect(input).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: "Hide API key" }));
    expect(input).toHaveAttribute("type", "password");

    await user.type(input, "secret-key");
    await user.click(screen.getByRole("button", { name: "Verify" }));

    expect(p.onKeySave).toHaveBeenCalledWith("secret-key");
    expect(await screen.findByText(/key verified and saved/i)).toBeInTheDocument();
  });

  it("shows an error when verification rejects the key", async () => {
    const user = userEvent.setup();
    const p = props({ onKeySave: vi.fn(async () => false) });
    render(<SettingsPanel {...p} />);

    await user.type(screen.getByLabelText("Gemini API key"), "bad-key");
    await user.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/rejected/i);
  });

  it("removes a stored key", async () => {
    const user = userEvent.setup();
    const p = props({ hasKey: true });
    render(<SettingsPanel {...p} />);

    await user.click(
      screen.getByRole("button", { name: /remove stored key/i })
    );
    expect(p.onKeyClear).toHaveBeenCalledTimes(1);
  });

  it("signs out", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<SettingsPanel {...p} />);

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(p.onLogout).toHaveBeenCalledTimes(1);
  });
});
