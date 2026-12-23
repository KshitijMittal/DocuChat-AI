import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Home from "./Home";

describe("Home", () => {
  it("shows the launch state, method and uploads a browsed PDF", () => {
    const onUpload = vi.fn();
    const { container } = render(<Home onUpload={onUpload} />);

    expect(screen.getByText(/ask the document\./i)).toBeInTheDocument();
    expect(screen.getByText(/how it works/i)).toBeInTheDocument();
    const input = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const file = new File(["%PDF"], "notes.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [file] } });

    expect(onUpload).toHaveBeenCalledWith(file);
  });

  it("uploads a dropped PDF", () => {
    const onUpload = vi.fn();
    render(<Home onUpload={onUpload} />);
    const file = new File(["%PDF"], "drop.pdf", { type: "application/pdf" });
    fireEvent.drop(screen.getByText(/drop a pdf here/i).closest("div")!, {
      dataTransfer: { files: [file] }
    });
    expect(onUpload).toHaveBeenCalledWith(file);
  });

  it("shows an upload error", () => {
    render(<Home onUpload={vi.fn()} error="Only PDF files are supported." />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Only PDF files are supported."
    );
  });
});
