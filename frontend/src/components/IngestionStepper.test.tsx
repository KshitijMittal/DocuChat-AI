import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { IngestionState } from "../lib/types";
import IngestionStepper, { STEPS } from "./IngestionStepper";

function state(overrides: Partial<IngestionState> = {}): IngestionState {
  return { steps: STEPS, current: 0, status: "active", ...overrides };
}

describe("IngestionStepper", () => {
  it("fills the whole bar across steps and shows a tick once full", () => {
    const { container, rerender } = render(<IngestionStepper state={state()} />);
    const bar = screen.getByRole("progressbar", { name: /upload progress/i });
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(bar.firstElementChild).toHaveStyle({ width: "4%" });
    expect(container.querySelector(".tick-pop")).toBeNull();

    rerender(<IngestionStepper state={state({ current: 2 })} />);
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(container.querySelector(".tick-pop")).toBeNull();

    rerender(
      <IngestionStepper state={state({ current: STEPS.length - 1 })} />
    );
    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(bar.firstElementChild).toHaveStyle({ width: "100%" });
    expect(container.querySelector(".tick-pop")).not.toBeNull();
  });

  it("keeps the full bar and tick in the completed state without a step list", () => {
    const { container } = render(
      <IngestionStepper
        state={state({
          current: STEPS.length - 1,
          status: "done",
          pageCount: 4,
          chunkCount: 12
        })}
      />
    );
    const bar = screen.getByRole("progressbar", { name: /upload progress/i });
    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(bar).toHaveAttribute("aria-valuetext", "Upload complete");
    expect(screen.getByText(/ready to ask/i)).toBeInTheDocument();
    expect(container.querySelector(".tick-draw")).not.toBeNull();
    expect(screen.queryByText(/extracting text/i)).toBeNull();
  });
});
