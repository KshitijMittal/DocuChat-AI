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
    name: "Ada Lovelace",
    onHome: vi.fn(),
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
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(screen.getByText("A", { selector: "span" })).toBeInTheDocument();
  });

  it("groups old chats under Today once they have recent activity", () => {
    const old = new Date();
    old.setDate(old.getDate() - 20);
    render(
      <Sidebar
        {...props({
          conversations: [
            {
              id: "c-old",
              title: "Old chat",
              document_ids: ["d1"],
              created_at: old.toISOString(),
              last_activity_at: new Date().toISOString()
            }
          ],
          activeId: "c-old",
          pins: []
        })}
      />
    );

    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.queryByText("Older")).toBeNull();
    expect(screen.getByText("Old chat")).toBeInTheDocument();
  });

  it("falls back to created_at when a chat has no activity timestamp", () => {
    const old = new Date();
    old.setDate(old.getDate() - 20);
    render(
      <Sidebar
        {...props({
          conversations: [
            {
              id: "c-old",
              title: "Quiet chat",
              document_ids: [],
              created_at: old.toISOString()
            }
          ],
          activeId: "c-old",
          pins: []
        })}
      />
    );

    expect(screen.getByText("Older")).toBeInTheDocument();
    expect(screen.queryByText("Today")).toBeNull();
  });

  it("falls back when there is no display name", () => {
    render(<Sidebar {...props({ name: null })} />);
    expect(screen.getByText("Account")).toBeInTheDocument();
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

  it("clicks the brand back to home", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<Sidebar {...p} />);

    await user.click(screen.getByRole("button", { name: /docuchat ai home/i }));
    expect(p.onHome).toHaveBeenCalledTimes(1);
  });

  it("opens the account menu from the whole row with only Sign out", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<Sidebar {...p} />);

    await user.click(
      screen.getByRole("button", { name: /Ada Lovelace.*ada@example\.com/i })
    );
    const items = await screen.findAllByRole("menuitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Sign out");
    expect(screen.queryByRole("menuitem", { name: /settings/i })).toBeNull();

    await user.click(items[0]);
    expect(p.onLogout).toHaveBeenCalledTimes(1);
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

  it("collapses the sidebar from its header control", async () => {
    const user = userEvent.setup();
    const onCollapse = vi.fn();
    render(<Sidebar {...props({ onCollapse })} />);

    await user.click(screen.getByRole("button", { name: /collapse sidebar/i }));
    expect(onCollapse).toHaveBeenCalledTimes(1);
  });

  it("marks the conversation that is generating a response", () => {
    render(<Sidebar {...props({ busyId: "c2" })} />);

    expect(
      screen.getByRole("status", {
        name: /generating response in contract review/i
      })
    ).toBeInTheDocument();
  });
});
