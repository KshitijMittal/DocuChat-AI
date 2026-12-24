import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Landing from "./Landing";
import { AuthProvider } from "../context/AuthContext";
import { signup } from "../lib/api";
import { finishGoogleSignIn, startGoogleSignIn } from "../lib/oauth";

vi.mock("../lib/api", () => ({ login: vi.fn(), signup: vi.fn() }));
vi.mock("../lib/oauth", () => ({
  startGoogleSignIn: vi.fn(),
  finishGoogleSignIn: vi.fn()
}));

describe("Landing", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, "", "/");
    vi.mocked(signup).mockReset();
    vi.mocked(startGoogleSignIn).mockReset();
    vi.mocked(finishGoogleSignIn).mockReset();
    vi.mocked(finishGoogleSignIn).mockResolvedValue(null);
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

  it("starts Google sign-in from the Google button", async () => {
    vi.mocked(startGoogleSignIn).mockResolvedValue();
    render(
      <AuthProvider>
        <Landing />
      </AuthProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    await waitFor(() => expect(startGoogleSignIn).toHaveBeenCalledTimes(1));
  });

  it("stores the session from a Google redirect callback", async () => {
    vi.mocked(finishGoogleSignIn).mockResolvedValue({
      access_token: "google-access",
      refresh_token: "google-refresh",
      user_id: "google-user",
      email: "user@example.com"
    });
    render(
      <AuthProvider>
        <Landing />
      </AuthProvider>
    );

    await waitFor(() =>
      expect(localStorage.getItem("dc_access_token")).toBe("google-access")
    );
    expect(localStorage.getItem("dc_email")).toBe("user@example.com");
  });

  it("shows a Google callback failure", async () => {
    vi.mocked(finishGoogleSignIn).mockRejectedValue(
      new Error("Google sign-in was cancelled or failed. Try again.")
    );
    render(
      <AuthProvider>
        <Landing />
      </AuthProvider>
    );

    expect(
      await screen.findByText(/google sign-in was cancelled or failed/i)
    ).toBeInTheDocument();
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
