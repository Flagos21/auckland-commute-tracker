import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "./LoginForm";
import { ResetPasswordForm } from "./ResetPasswordForm";

afterEach(() => vi.unstubAllGlobals());

const ok = (status: number, body: unknown = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("password reset", () => {
  it("requests a reset link from the sign-in form", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok(202, { detail: "sent" }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LoginForm onLoggedIn={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "Forgot your password?" }));
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Email"), "kiwi@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/password-reset/request");
    expect(await screen.findByRole("status")).toHaveTextContent(/reset link/);
  });

  it("checks both passwords match before calling the API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok(204));
    vi.stubGlobal("fetch", fetchMock);
    render(<ResetPasswordForm token="tok" onDone={vi.fn()} />);

    await userEvent.type(screen.getByLabelText("New password"), "brand-new-pass");
    await userEvent.type(screen.getByLabelText("Repeat new password"), "different-pass");
    await userEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(screen.getByRole("alert")).toHaveTextContent("don't match");
    expect(fetchMock).not.toHaveBeenCalled();

    await userEvent.clear(screen.getByLabelText("Repeat new password"));
    await userEvent.type(screen.getByLabelText("Repeat new password"), "brand-new-pass");
    await userEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByText("Password updated")).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      token: "tok",
      new_password: "brand-new-pass",
    });
  });
});
