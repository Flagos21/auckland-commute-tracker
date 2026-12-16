import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api/client";

export function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api.changePassword(current, next);
      setMsg({ ok: true, text: "Password changed." });
      setCurrent("");
      setNext("");
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Something went wrong" });
    }
  }

  if (!open) {
    return (
      <button type="button" className="link small" onClick={() => setOpen(true)}>
        Change password
      </button>
    );
  }
  return (
    <form className="panel auth" onSubmit={submit} aria-label="change password">
      <h2>Change password</h2>
      <label>
        Current password
        <input
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
        />
      </label>
      <label>
        New password
        <input
          type="password"
          minLength={8}
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
        />
      </label>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "notice" : "error"}>
          {msg.text}
        </p>
      )}
      <div className="row">
        <button type="submit">Save</button>
        <button type="button" className="link" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </form>
  );
}
