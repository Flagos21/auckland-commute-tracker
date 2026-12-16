import { useEffect, useState } from "react";
import { api, type Stop } from "../api/client";

interface Props {
  onPick: (stop: Stop) => void;
  debounceMs?: number;
}

export function StopSearch({ onPick, debounceMs = 250 }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Stop[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api
        .searchStops(q.trim(), ctrl.signal)
        .then((r) => {
          setResults(r);
          setOpen(true);
        })
        .catch(() => undefined);
    }, debounceMs);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, debounceMs]);

  return (
    <div className="stop-search">
      <input
        placeholder="Search a stop: Britomart, Newmarket, 7148…"
        aria-label="Search stops"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
      />
      {open && results.length > 0 && (
        <ul role="listbox" className="results">
          {results.map((s) => (
            <li key={s.stop_id}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  onPick(s);
                  setQ("");
                  setResults([]);
                  setOpen(false);
                }}
              >
                <span>{s.name}</span>
                {s.code && <span className="muted">Stop {s.code}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
