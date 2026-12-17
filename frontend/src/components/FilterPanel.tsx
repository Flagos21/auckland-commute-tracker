import type { Route } from "../api/client";
import { MODE_COLORS, MODE_LABELS, MODES, type Mode } from "../lib/vehicles";

interface Props {
  routes: Route[];
  route: string;
  onRoute: (r: string) => void;
  modes: Set<Mode>;
  onToggleMode: (m: Mode) => void;
  counts: Record<Mode, number>;
  shown: number;
  showOutOfService: boolean;
  onShowOutOfService: (v: boolean) => void;
  updatedAt: Date | null;
}

export function FilterPanel(p: Props) {
  const match = p.routes.find((r) => r.short_name.toUpperCase() === p.route.trim().toUpperCase());
  return (
    <section className="panel filters" aria-label="filters">
      <div className="stat">
        <span className="stat-number">{p.shown.toLocaleString()}</span>
        <span className="muted">
          vehicles on the map
          {p.updatedAt && <> · updated {p.updatedAt.toLocaleTimeString()}</>}
        </span>
      </div>

      <label className="field">
        Route
        <div className="route-input">
          <input
            list="route-options"
            placeholder="e.g. 906, NX1, WEST"
            value={p.route}
            onChange={(e) => p.onRoute(e.target.value)}
          />
          {p.route && (
            <button type="button" className="clear" aria-label="Clear route" onClick={() => p.onRoute("")}>
              ×
            </button>
          )}
        </div>
        <datalist id="route-options">
          {p.routes.map((r) => (
            <option key={r.short_name} value={r.short_name}>
              {`${r.long_name ?? ""} (${r.active_vehicles} live)`}
            </option>
          ))}
        </datalist>
      </label>
      {match?.long_name && <p className="muted route-name">{match.long_name}</p>}

      <div className="chips" role="group" aria-label="transport mode">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            className={`chip ${p.modes.has(m) ? "on" : ""}`}
            aria-pressed={p.modes.has(m)}
            onClick={() => p.onToggleMode(m)}
            style={{ "--chip": MODE_COLORS[m] } as React.CSSProperties}
          >
            <span className="dot" />
            {MODE_LABELS[m]} <span className="count">{p.counts[m]}</span>
          </button>
        ))}
      </div>

      <label className="check">
        <input
          type="checkbox"
          checked={p.showOutOfService}
          onChange={(e) => p.onShowOutOfService(e.target.checked)}
        />
        Show vehicles not in service
      </label>
    </section>
  );
}
