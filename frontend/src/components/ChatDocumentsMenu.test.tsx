import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Conversation, DocumentItem } from "../lib/types";
import { getDocumentFile, getDocumentPreview } from "../lib/api";
import ChatDocumentsMenu from "./ChatDocumentsMenu";

vi.mock("../lib/api", () => ({
  getDocumentPreview: vi.fn(),
  getDocumentFile: vi.fn()
}));

const documents: DocumentItem[] = [
  {
    id: "d1",
    filename: "report.pdf",
    total_pages: 12,
    total_chunks: 40,
    created_at: new Date().toISOString()
  },
  {
    id: "d2",
    filename: "notes.pdf",
    total_pages: 3,
    total_chunks: 8,
    created_at: new Date().toISOString()
  }
];

const conversation: Conversation = {
  id: "c1",
  title: "Report chat",
  document_ids: ["d1", "d2", "d1"],
  created_at: new Date().toISOString()
};

describe("ChatDocumentsMenu", () => {
  beforeEach(() => {
    vi.mocked(getDocumentPreview).mockReset();
    vi.mocked(getDocumentFile).mockReset();
    vi.mocked(getDocumentFile).mockRejectedValue(new Error("no stored file"));
  });

  it("lists the unique documents bound to this chat without delete controls", async () => {
    const user = userEvent.setup();
    render(
      <ChatDocumentsMenu conversation={conversation} documents={documents} />
    );

    await user.click(
      screen.getByRole("button", { name: /documents in this chat/i })
    );

    expect(screen.getByText("report.pdf")).toBeInTheDocument();
    expect(screen.getByText("notes.pdf")).toBeInTheDocument();
    expect(screen.getByText("2 documents")).toBeInTheDocument();
    expect(screen.getAllByRole("menuitem")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /delete|remove/i })).toBeNull();
  });

  it("opens a preview of the clicked document", async () => {
    vi.mocked(getDocumentPreview).mockResolvedValue({
      ...documents[0],
      pages: [{ page_num: 1, text: "Annual report introduction text." }]
    });
    const user = userEvent.setup();
    render(
      <ChatDocumentsMenu conversation={conversation} documents={documents} />
    );

    await user.click(
      screen.getByRole("button", { name: /documents in this chat/i })
    );
    await user.click(screen.getByRole("menuitem", { name: /report\.pdf/i }));

    expect(getDocumentPreview).toHaveBeenCalledWith("d1");
    const dialog = await screen.findByRole("dialog", {
      name: "report.pdf"
    });
    expect(dialog).toHaveTextContent("Annual report introduction text.");
  });

  it("opens the full PDF in a viewer when the file is available", async () => {
    vi.mocked(getDocumentPreview).mockResolvedValue({
      ...documents[0],
      pages: []
    });
    vi.mocked(getDocumentFile).mockResolvedValue(
      new Blob(["%PDF-1.7"], { type: "application/pdf" })
    );
    const createObjectURL = vi.fn(() => "blob:pdf-1");
    const revokeObjectURL = vi.fn();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    try {
      const user = userEvent.setup();
      render(
        <ChatDocumentsMenu conversation={conversation} documents={documents} />
      );

      await user.click(
        screen.getByRole("button", { name: /documents in this chat/i })
      );
      await user.click(screen.getByRole("menuitem", { name: /report\.pdf/i }));

      expect(getDocumentFile).toHaveBeenCalledWith("d1");
      const frame = await screen.findByTitle("report.pdf PDF");
      expect(frame).toHaveAttribute("src", "blob:pdf-1");
      expect(createObjectURL).toHaveBeenCalled();
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it("renders nothing when the chat has no documents", () => {
    render(
      <ChatDocumentsMenu
        conversation={{ ...conversation, document_ids: [] }}
        documents={documents}
      />
    );
    expect(
      screen.queryByRole("button", { name: /documents in this chat/i })
    ).toBeNull();
  });
});
