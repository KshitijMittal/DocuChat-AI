import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Landing from "./Landing";
import { AuthProvider } from "../context/AuthContext";
import { signup } from "../lib/api";

vi.mock("../lib/api", () => ({ login: vi.fn(), signup: vi.fn() }));

describe("Landing", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(signup).mockReset();
  });

  it("asks the user to confirm their email when signup returns no session", async () => {
    vi.mocked(signup).mockResolvedValue({
      access_token: "",
      refresh_token: "",
      user_id: "",
      email: "a@b.co"
    });

    render(
      <AuthProvider>
        <Landing />
      </AuthProvider>
    );

    // First "Create account" is the mode tab, second is the submit button.
    fireEvent.click(screen.getAllByRole("button", { name: "Create account" })[0]);
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "a@b.co" }
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: "secret1" }
    });
    fireEvent.submit(screen.getByLabelText(/email/i).closest("form")!);

    expect(
      await screen.findByText(/check your inbox/i)
    ).toBeInTheDocument();
    expect(signup).toHaveBeenCalledWith("a@b.co", "secret1");
  });

  it("tells the user when their session expired", () => {
    render(
      <AuthProvider>
        <Landing />
      </AuthProvider>
    );
    act(() => {
      window.dispatchEvent(new Event("dc:session-expired"));
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      /your session expired/i
    );
  });
});
