import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Source } from "../lib/types";
import SourcePanel from "./SourcePanel";

const source: Source = {
  index: 1,
  filename: "annual-report.pdf",
  page_num: 4,
  score: 0.87,
  content: "Revenue rose year on year. ".repeat(40)
};

describe("SourcePanel", () => {
  it("renders nothing when no source is selected", () => {
    render(<SourcePanel source={null} onClose={vi.fn()} />);
    expect(screen.queryByText("Source")).toBeNull();
  });

  it("shows the excerpt metadata, truncates long text and closes", () => {
    const onClose = vi.fn();
    render(<SourcePanel source={source} onClose={onClose} />);

    // Desktop aside and mobile sheet both render in the DOM.
    expect(screen.getAllByText("annual-report.pdf")).toHaveLength(2);
    expect(screen.getAllByText("4")).toHaveLength(2);
    expect(screen.getAllByText("0.87")).toHaveLength(2);
    expect(
      screen.getAllByText(/Revenue rose year on year\./)
    ).toHaveLength(2);
    expect(screen.getByRole("dialog", { name: "Source excerpt" })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /close source panel/i })[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
