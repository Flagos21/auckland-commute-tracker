import { useEffect, useState } from "react";
import { api, type Stop } from "../api/client";
import { StopOption } from "./StopOption";

interface Props {
  onPick: (stop: Stop) => void;
  /** Called with the user's position when "Stops near me" finds it. */
  onLocate?: (lat: number, lon: number) => void;
  debounceMs?: number;
}

type NearState = { status: "idle" | "locating" | "empty" | "denied" } | { status: "ok"; stops: Stop[] };

export function StopSearch({ onPick, onLocate, debounceMs = 250 }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Stop[]>([]);
  const [near, setNear] = useState<NearState>({ status: "idle" });

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api
        .searchStops(q.trim(), ctrl.signal)
        .then(setResults)
        .catch(() => undefined);
    }, debounceMs);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, debounceMs]);

  function pick(s: Stop) {
    onPick(s);
    setQ("");
    setResults([]);
    setNear({ status: "idle" });
  }

  function findNearMe() {
    if (!("geolocation" in navigator)) {
      setNear({ status: "denied" });
      return;
    }
    setNear({ status: "locating" });
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        onLocate?.(coords.latitude, coords.longitude);
        try {
          const stops = await api.nearbyStops(coords.latitude, coords.longitude);
          setNear(stops.length ? { status: "ok", stops } : { status: "empty" });
        } catch {
          setNear({ status: "empty" });
        }
      },
      () => setNear({ status: "denied" }),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  const list = results.length ? results : near.status === "ok" ? near.stops : [];

  return (
    <div className="stop-search">
      <input
        placeholder="Stop name or number (e.g. Britomart, 7148)"
        aria-label="Search stops"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="row stop-actions">
        <button type="button" className="ghost small" onClick={findNearMe} disabled={near.status === "locating"}>
          {near.status === "locating" ? "Locating…" : "Stops near me"}
        </button>
        <span className="muted">or tap a stop on the map</span>
      </div>
      {near.status === "empty" && (
        <p className="muted">No stops within 1 km of you. Outside Auckland? Zoom in on the map and tap a stop.</p>
      )}
      {near.status === "denied" && (
        <p className="muted">Location isn't available. Allow it in your browser or tap a stop on the map.</p>
      )}
      {list.length > 0 && (
        <ul role="listbox" className="results">
          {list.map((s) => (
            <StopOption key={s.stop_id} stop={s} onPick={pick} />
          ))}
        </ul>
      )}
    </div>
  );
}
