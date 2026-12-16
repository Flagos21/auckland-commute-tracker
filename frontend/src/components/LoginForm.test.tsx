import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "./LoginForm";

function mockFetch(responses: Array<{ status: number; body: unknown }>) {
  const fn = vi.fn();
  for (const r of responses) {
    fn.mockResolvedValueOnce(
      new Response(JSON.stringify(r.body), {
        status: r.status,
        headers: { "Content-Type": "application/json" },
      }),
    );
  }
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("LoginForm", () => {
  it("stores the token and calls onLoggedIn on success", async () => {
    mockFetch([{ status: 200, body: { access_token: "abc", token_type: "bearer" } }]);
    const onLoggedIn = vi.fn();
    render(<LoginForm onLoggedIn={onLoggedIn} />);

    await userEvent.type(screen.getByLabelText("Email"), "kiwi@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "correct-horse");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onLoggedIn).toHaveBeenCalled();
    expect(localStorage.getItem("act.token")).toBe("abc");
  });

  it("shows the API error message", async () => {
    mockFetch([{ status: 401, body: { detail: "Incorrect email or password" } }]);
    render(<LoginForm onLoggedIn={vi.fn()} />);

    await userEvent.type(screen.getByLabelText("Email"), "kiwi@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-pass");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password");
  });

  it("registers before logging in when in sign-up mode", async () => {
    const fetchMock = mockFetch([
      { status: 201, body: { id: 1, email: "kiwi@example.com" } },
      { status: 200, body: { access_token: "xyz" } },
    ]);
    render(<LoginForm onLoggedIn={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /sign up/i }));
    await userEvent.type(screen.getByLabelText("Email"), "kiwi@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "correct-horse");
    await userEvent.click(screen.getByRole("button", { name: "Sign up" }));

    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "/api/auth/register",
      "/api/auth/token",
    ]);
  });
});
