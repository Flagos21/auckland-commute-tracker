import { useState, type FormEvent } from "react";
import type { DelayAlert, Favorite } from "../api/client";

interface Props {
  favorites: Favorite[];
  alerts: DelayAlert[];
  onAdd: (stopId: string, label: string, minutes: number) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

export function Favorites({ favorites, alerts, onAdd, onDelete }: Props) {
  const [stopId, setStopId] = useState("");
  const [label, setLabel] = useState("");
  const [minutes, setMinutes] = useState(5);

  async function submit(e: FormEvent) {
    e.preventDefault();
    await onAdd(stopId.trim(), label.trim(), minutes);
    setStopId("");
    setLabel("");
  }

  const alertFor = (id: number) => alerts.find((a) => a.favorite_id === id);

  return (
    <section className="card">
      <h2>My stops</h2>
      {favorites.length === 0 && <p className="muted">No saved stops yet.</p>}
      <ul className="favorites">
        {favorites.map((f) => {
          const alert = alertFor(f.id);
          const worst = alert ? Math.round(alert.delays[0].delay_seconds / 60) : null;
          return (
            <li key={f.id} className={alert ? "delayed" : ""}>
              <div>
                <strong>{f.label}</strong> <span className="muted">#{f.stop_id}</span>
                {worst != null && <p className="warn">Running up to {worst} min late</p>}
              </div>
              <button className="link" onClick={() => onDelete(f.id)} aria-label={`Remove ${f.label}`}>
                Remove
              </button>
            </li>
          );
        })}
      </ul>
      <form onSubmit={submit} className="add-stop" aria-label="add stop">
        <input placeholder="Stop ID" value={stopId} onChange={(e) => setStopId(e.target.value)} required />
        <input placeholder="Label" value={label} onChange={(e) => setLabel(e.target.value)} required />
        <input
          type="number"
          min={1}
          max={60}
          value={minutes}
          aria-label="Alert threshold (minutes)"
          onChange={(e) => setMinutes(Number(e.target.value))}
        />
        <button type="submit">Save stop</button>
      </form>
    </section>
  );
}
