import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api/client";

interface Props {
  onLoggedIn: () => void;
}

type Mode = "login" | "register" | "forgot";

const TITLES: Record<Mode, string> = {
  login: "Sign in",
  register: "Create account",
  forgot: "Reset password",
};

export function LoginForm({ onLoggedIn }: Props) {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function switchTo(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === "forgot") {
        await api.requestPasswordReset(email);
        setNotice(
          "If that email has an account, we've sent a reset link. Running locally? The link is printed in the backend terminal.",
        );
        return;
      }
      if (mode === "register") await api.register(email, password);
      await api.login(email, password);
      onLoggedIn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel auth" onSubmit={submit} aria-label="authentication">
      <h2>{TITLES[mode]}</h2>
      <p className="muted help">
        {mode === "forgot"
          ? "Enter your email and we'll send you a link to choose a new password."
          : "Sign in to save your stops and get delay alerts."}
      </p>
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      {mode !== "forgot" && (
        <label>
          Password
          <input
            type="password"
            value={password}
            minLength={8}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {mode === "login" ? "Sign in" : mode === "register" ? "Sign up" : "Send reset link"}
      </button>
      {mode === "login" && (
        <>
          <button type="button" className="link" onClick={() => switchTo("forgot")}>
            Forgot your password?
          </button>
          <button type="button" className="link" onClick={() => switchTo("register")}>
            No account? Sign up
          </button>
        </>
      )}
      {mode !== "login" && (
        <button type="button" className="link" onClick={() => switchTo("login")}>
          Back to sign in
        </button>
      )}
    </form>
  );
}
