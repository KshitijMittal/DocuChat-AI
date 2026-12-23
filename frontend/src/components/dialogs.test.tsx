import { useRef, useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ConfirmDialog,
  DialogShell,
  DrawerShell,
  RenameDialog
} from "./dialogs";

function DrawerHarness() {
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  return (
    <>
      <button ref={openerRef} type="button" onClick={() => setOpen(true)}>
        Open drawer
      </button>
      <button type="button">Outside</button>
      <DrawerShell
        open={open}
        onOpenChange={setOpen}
        title="Conversations"
        returnFocusRef={openerRef}
      >
        <button type="button">Inside first</button>
        <button type="button">Inside last</button>
      </DrawerShell>
    </>
  );
}

describe("dialogs", () => {
  it("renders DialogShell with title and closes from the close button", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <DialogShell open onOpenChange={onOpenChange} title="Settings">
        <p>Body</p>
      </DialogShell>
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Settings" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /close dialog/i }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("calls onConfirm and closes from ConfirmDialog", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Delete conversation"
        description="This removes it."
        confirmLabel="Delete"
        destructive
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
      />
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("submits a trimmed name from RenameDialog", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <RenameDialog
        open
        initial="Old name"
        onOpenChange={onOpenChange}
        onSave={onSave}
      />
    );

    const input = screen.getByLabelText("Conversation name");
    await user.clear(input);
    await user.type(input, "  New name  ");
    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(onSave).toHaveBeenCalledWith("New name");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("traps focus in DrawerShell and returns it to the opener on Esc", async () => {
    const user = userEvent.setup();
    render(<DrawerHarness />);

    const opener = screen.getByRole("button", { name: "Open drawer" });
    await user.click(opener);

    const dialog = screen.getByRole("dialog", { name: "Conversations" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));

    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
