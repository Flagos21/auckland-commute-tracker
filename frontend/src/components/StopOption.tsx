import type { Stop } from "../api/client";

/** One stop in a list, with enough detail to tell same-name stops apart. */
export function StopOption({ stop, onPick }: { stop: Stop; onPick: (s: Stop) => void }) {
  const towards = stop.headsigns?.slice(0, 2).join(" · ");
  const routes = stop.routes ?? [];
  return (
    <li>
      <button type="button" role="option" aria-selected={false} className="stop-option" onClick={() => onPick(stop)}>
        <span className="stop-title">
          <span>{stop.name}</span>
          {stop.distance_m != null && <span className="muted">{stop.distance_m} m</span>}
        </span>
        {towards && <span className="towards">towards {towards}</span>}
        <span className="muted">
          {stop.code ? `Stop ${stop.code}` : ""}
          {routes.length > 0 && (
            <>
              {stop.code ? " · " : ""}
              {routes.slice(0, 6).map((r) => (
                <span key={r} className="route-pill">
                  {r}
                </span>
              ))}
              {routes.length > 6 && ` +${routes.length - 6}`}
            </>
          )}
        </span>
      </button>
    </li>
  );
}
