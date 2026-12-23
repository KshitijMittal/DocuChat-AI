import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { DocumentItem } from "../lib/types";
import Home from "./Home";

const docs: DocumentItem[] = [
  {
    id: "d1",
    filename: "report.pdf",
    total_pages: 12,
    total_chunks: 40,
    created_at: new Date().toISOString()
  } as DocumentItem
];

describe("Home", () => {
  it("shows the method and uploads a dropped or browsed PDF", () => {
    const onUpload = vi.fn();
    const { container } = render(
      <Home documents={[]} onUpload={onUpload} onSuggestion={vi.fn()} />
    );

    expect(screen.getByText(/how it works/i)).toBeInTheDocument();
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["%PDF"], "notes.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [file] } });

    expect(onUpload).toHaveBeenCalledWith(file);
  });

  it("lists documents and sends a suggested question", async () => {
    const user = userEvent.setup();
    const onSuggestion = vi.fn();
    render(
      <Home documents={docs} onUpload={vi.fn()} onSuggestion={onSuggestion} />
    );

    expect(screen.getByText("report.pdf")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /summarise this document/i })
    );
    expect(onSuggestion).toHaveBeenCalledWith(
      "Summarise this document in five points"
    );
  });

  it("caps the document list at five and points to Settings for the rest", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      ...docs[0],
      id: `d${i}`,
      filename: `doc-${i}.pdf`
    }));
    render(<Home documents={many} onUpload={vi.fn()} onSuggestion={vi.fn()} />);

    expect(screen.getByText("doc-4.pdf")).toBeInTheDocument();
    expect(screen.queryByText("doc-5.pdf")).toBeNull();
    expect(screen.getByText(/2 more in settings/i)).toBeInTheDocument();
  });
});
