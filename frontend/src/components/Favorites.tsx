import { useState } from "react";
import type { DelayAlert, Favorite, Stop } from "../api/client";
import { StopSearch } from "./StopSearch";

interface Props {
  favorites: Favorite[];
  alerts: DelayAlert[];
  onAdd: (stopId: string, label: string, minutes: number) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onFocus?: (stopId: string) => void;
}

export function Favorites({ favorites, alerts, onAdd, onDelete, onFocus }: Props) {
  const [picked, setPicked] = useState<Stop | null>(null);
  const [minutes, setMinutes] = useState(5);
  const [error, setError] = useState<string | null>(null);

  const alertFor = (id: number) => alerts.find((a) => a.favorite_id === id);

  async function save() {
    if (!picked) return;
    setError(null);
    try {
      await onAdd(picked.stop_id, picked.name, minutes);
      setPicked(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save stop");
    }
  }

  return (
    <section className="panel">
      <h2>My stops</h2>
      <p className="muted help">
        Save the stops you use. They show up in yellow on the map and turn orange here when a
        service arriving there is running later than your limit.
      </p>
      {favorites.length === 0 && <p className="muted">No saved stops yet.</p>}
      <ul className="favorites">
        {favorites.map((f) => {
          const alert = alertFor(f.id);
          const worst = alert ? Math.round(alert.delays[0].delay_seconds / 60) : null;
          return (
            <li key={f.id} className={alert ? "delayed" : ""}>
              <button type="button" className="fav-name" onClick={() => onFocus?.(f.stop_id)}>
                <strong>{f.label}</strong>
                <span className="muted"> · alert at {f.delay_alert_minutes} min</span>
                {worst != null && <span className="warn">Running up to {worst} min late</span>}
              </button>
              <button className="link" onClick={() => onDelete(f.id)} aria-label={`Remove ${f.label}`}>
                Remove
              </button>
            </li>
          );
        })}
      </ul>

      {picked ? (
        <div className="add-stop">
          <p>
            <strong>{picked.name}</strong>
            {picked.code && <span className="muted"> · Stop {picked.code}</span>}
          </p>
          <label className="field inline">
            Alert me when late by
            <input
              type="number"
              min={1}
              max={60}
              value={minutes}
              aria-label="Alert threshold (minutes)"
              onChange={(e) => setMinutes(Number(e.target.value))}
            />
            min
          </label>
          <div className="row">
            <button type="button" onClick={save}>
              Save stop
            </button>
            <button type="button" className="link" onClick={() => setPicked(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <StopSearch onPick={setPicked} />
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
