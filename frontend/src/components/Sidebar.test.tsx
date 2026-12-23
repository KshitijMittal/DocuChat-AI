import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Conversation } from "../lib/types";
import Sidebar from "./Sidebar";

const conversations: Conversation[] = [
  {
    id: "c1",
    title: "Annual report",
    document_ids: ["d1"],
    created_at: new Date().toISOString()
  },
  {
    id: "c2",
    title: "Contract review",
    document_ids: [],
    created_at: new Date().toISOString()
  }
];

function props(
  overrides: Partial<ComponentProps<typeof Sidebar>> = {}
): ComponentProps<typeof Sidebar> {
  return {
    conversations,
    activeId: "c1",
    pins: ["c2"],
    email: "ada@example.com",
    onSelect: vi.fn(),
    onNewConversation: vi.fn(),
    onRename: vi.fn(),
    onTogglePin: vi.fn(),
    onDelete: vi.fn(),
    onOpenSettings: vi.fn(),
    onLogout: vi.fn(),
    ...overrides
  };
}

describe("Sidebar", () => {
  it("groups pinned and dated conversations and shows the account", () => {
    render(<Sidebar {...props()} />);

    expect(screen.getByText("Pinned")).toBeInTheDocument();
    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.getByText("Annual report")).toBeInTheDocument();
    expect(screen.getByText("Contract review")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
  });

  it("shows the empty state and starts a new conversation", async () => {
    const user = userEvent.setup();
    const p = props({ conversations: [], pins: [] });
    render(<Sidebar {...p} />);

    expect(screen.getByText(/no conversations yet/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /new conversation/i }));
    expect(p.onNewConversation).toHaveBeenCalledTimes(1);
  });

  it("selects a conversation and closes the mobile drawer", async () => {
    const user = userEvent.setup();
    const p = props({ onClose: vi.fn() });
    render(<Sidebar {...p} />);

    await user.click(screen.getByText("Contract review"));
    expect(p.onSelect).toHaveBeenCalledWith("c2");
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it("renames a conversation through the actions menu", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<Sidebar {...p} />);

    await user.click(
      screen.getByRole("button", { name: "Actions for Annual report" })
    );
    await user.click(screen.getByRole("menuitem", { name: /rename/i }));

    const input = await screen.findByLabelText("Conversation name");
    await user.clear(input);
    await user.type(input, "Board report");
    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(p.onRename).toHaveBeenCalledWith("c1", "Board report");
  });

  it("deletes a conversation only after confirming", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<Sidebar {...p} />);

    await user.click(
      screen.getByRole("button", { name: "Actions for Contract review" })
    );
    await user.click(screen.getByRole("menuitem", { name: /^delete$/i }));

    const dialog = await screen.findByRole("dialog", {
      name: "Delete conversation"
    });
    await user.click(
      Array.from(dialog.querySelectorAll("button")).find(
        (b) => b.textContent === "Delete"
      )!
    );

    expect(p.onDelete).toHaveBeenCalledWith("c2");
  });

  it("opens settings from the rail", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<Sidebar {...p} />);

    await user.click(screen.getByRole("button", { name: /^settings$/i }));
    expect(p.onOpenSettings).toHaveBeenCalledTimes(1);
  });
});
