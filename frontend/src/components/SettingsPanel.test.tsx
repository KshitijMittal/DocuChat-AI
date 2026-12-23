import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentItem } from "../lib/types";
import { deleteDocument, getDocuments } from "../lib/api";
import SettingsPanel from "./SettingsPanel";

vi.mock("../lib/api", () => ({
  getDocuments: vi.fn(),
  deleteDocument: vi.fn()
}));

const doc: DocumentItem = {
  id: "d1",
  filename: "report.pdf",
  total_pages: 12,
  total_chunks: 40,
  created_at: new Date().toISOString()
} as DocumentItem;

function props(overrides: Record<string, unknown> = {}) {
  return {
    open: true,
    onClose: vi.fn(),
    email: "ada@example.com",
    name: "Ada",
    hasKey: false,
    onNameSave: vi.fn(),
    onKeySave: vi.fn(async () => true),
    onKeyClear: vi.fn(),
    onDocumentsChanged: vi.fn(),
    onLogout: vi.fn(),
    ...overrides
  };
}

describe("SettingsPanel", () => {
  beforeEach(() => {
    vi.mocked(getDocuments).mockReset();
    vi.mocked(getDocuments).mockResolvedValue([]);
    vi.mocked(deleteDocument).mockReset();
    vi.mocked(deleteDocument).mockResolvedValue(undefined as never);
  });

  it("uses a mono label for the display-name field and labels the library count", async () => {
    vi.mocked(getDocuments).mockResolvedValue([doc]);
    render(<SettingsPanel {...props()} />);

    expect(screen.getByLabelText("Display name")).toBeInTheDocument();
    expect(screen.getByText("Display name")).toHaveClass("label");
    expect(screen.getByRole("heading", { name: "Document library" })).toBeInTheDocument();
    expect(await screen.findByText("report.pdf")).toBeInTheDocument();
    expect(screen.getByText("1 doc")).toBeInTheDocument();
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

  it("verifies and clears an API key", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<SettingsPanel {...p} />);

    await user.type(screen.getByLabelText("Gemini API key"), "secret-key");
    await user.click(screen.getByRole("button", { name: "Verify" }));

    expect(p.onKeySave).toHaveBeenCalledWith("secret-key");
    expect(await screen.findByText(/key verified and saved/i)).toBeInTheDocument();
  });

  it("deletes a document through the inline confirmation", async () => {
    vi.mocked(getDocuments).mockResolvedValue([doc]);
    const user = userEvent.setup();
    const p = props();
    render(<SettingsPanel {...p} />);

    await user.click(
      await screen.findByRole("button", { name: "Delete report.pdf" })
    );
    await user.click(screen.getByRole("button", { name: "Remove" }));

    expect(deleteDocument).toHaveBeenCalledWith("d1");
    await waitFor(() =>
      expect(screen.queryByText("report.pdf")).not.toBeInTheDocument()
    );
    expect(p.onDocumentsChanged).toHaveBeenCalled();
  });

  it("signs out", async () => {
    const user = userEvent.setup();
    const p = props();
    render(<SettingsPanel {...p} />);

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(p.onLogout).toHaveBeenCalledTimes(1);
  });
});
