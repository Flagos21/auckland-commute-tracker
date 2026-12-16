import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  tokenStore,
  type DelayAlert,
  type Favorite,
  type Route,
  type Stop,
  type Vehicle,
} from "./api/client";
import { Favorites } from "./components/Favorites";
import { FilterPanel } from "./components/FilterPanel";
import type { MapTheme } from "./components/LiveMap";
import { ChangePassword } from "./components/ChangePassword";
import { LoginForm } from "./components/LoginForm";
import { ResetPasswordForm } from "./components/ResetPasswordForm";
import { countByMode, filterVehicles, MODES, type Mode } from "./lib/vehicles";

const REFRESH_MS = 15_000;

// MapLibre is ~1 MB: load it in its own chunk so the panels render immediately.
const LiveMap = lazy(() => import("./components/LiveMap").then((m) => ({ default: m.LiveMap })));

/** Runs `fn` now and every `ms`, pausing while the tab is hidden. */
function usePolling(fn: () => void, ms: number, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let id: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      fn();
      id = setInterval(fn, ms);
    };
    const stop = () => clearInterval(id);
    const onVisibility = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fn, ms, enabled]);
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(() => Boolean(tokenStore.get()));
  const [resetToken, setResetToken] = useState(() =>
    new URLSearchParams(window.location.search).get("reset_token"),
  );
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [route, setRoute] = useState("");
  const [modes, setModes] = useState<Set<Mode>>(() => new Set(MODES));
  const [showOutOfService, setShowOutOfService] = useState(false);
  const [theme, setTheme] = useState<MapTheme>("dark");
  const [is3d, setIs3d] = useState(true);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [favStops, setFavStops] = useState<Record<string, Stop>>({});
  const [focus, setFocus] = useState<Stop | null>(null);
  const [homeKey, setHomeKey] = useState(0);
  const [pickedStop, setPickedStop] = useState<Stop | null>(null);
  const [alerts, setAlerts] = useState<DelayAlert[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadVehicles = useCallback(async () => {
    try {
      const [vs, rs] = await Promise.all([api.vehicles(showOutOfService), api.routes()]);
      setVehicles(vs);
      setRoutes(rs);
      setUpdatedAt(new Date());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load vehicles");
    }
  }, [showOutOfService]);

  const loadMine = useCallback(async () => {
    try {
      const [favs, al] = await Promise.all([api.favorites(), api.alerts()]);
      setFavorites(favs);
      setAlerts(al);
    } catch {
      tokenStore.clear();
      setLoggedIn(false);
    }
  }, []);

  usePolling(loadVehicles, REFRESH_MS);
  usePolling(loadMine, REFRESH_MS, loggedIn);

  // Resolve coordinates for saved stops (once per stop).
  useEffect(() => {
    const missing = favorites.filter((f) => !favStops[f.stop_id]);
    if (missing.length === 0) return;
    Promise.all(missing.map((f) => api.stop(f.stop_id).catch(() => null))).then((found) =>
      setFavStops((prev) => {
        const next = { ...prev };
        for (const s of found) if (s) next[s.stop_id] = s;
        return next;
      }),
    );
  }, [favorites, favStops]);

  const visible = useMemo(() => filterVehicles(vehicles, { modes, route }), [vehicles, modes, route]);
  const counts = useMemo(
    () => countByMode(filterVehicles(vehicles, { modes: new Set(MODES), route })),
    [vehicles, route],
  );
  const savedStops = useMemo(
    () => favorites.map((f) => favStops[f.stop_id]).filter((s): s is Stop => Boolean(s)),
    [favorites, favStops],
  );
  const routeIsValid = routes.some((r) => r.short_name.toUpperCase() === route.trim().toUpperCase());

  return (
    <div className={`app theme-${theme}`}>
      <Suspense fallback={<div className="map map-loading">Loading map…</div>}>
        <LiveMap
          vehicles={visible}
          stops={savedStops}
          theme={theme}
          is3d={is3d}
          fitKey={routeIsValid ? route.trim().toUpperCase() : ""}
          focus={focus}
          homeKey={homeKey}
          canSave={loggedIn}
          onSaveStop={setPickedStop}
        />
      </Suspense>

      <header className="topbar">
        <h1>
          Auckland <span>Live</span>
        </h1>
        <div className="row">
          <button type="button" className="ghost" onClick={() => setHomeKey((k) => k + 1)}>
            Back to Auckland
          </button>
          <button type="button" className="ghost" onClick={() => setIs3d((v) => !v)}>
            {is3d ? "2D" : "3D"}
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          >
            {theme === "dark" ? "Light map" : "Dark map"}
          </button>
          {loggedIn && (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                tokenStore.clear();
                setLoggedIn(false);
                setFavorites([]);
              }}
            >
              Sign out
            </button>
          )}
        </div>
      </header>

      <div className="side left">
        <FilterPanel
          routes={routes}
          route={route}
          onRoute={setRoute}
          modes={modes}
          onToggleMode={(m) =>
            setModes((prev) => {
              const next = new Set(prev);
              if (next.has(m)) next.delete(m);
              else next.add(m);
              return next;
            })
          }
          counts={counts}
          shown={visible.length}
          showOutOfService={showOutOfService}
          onShowOutOfService={setShowOutOfService}
          updatedAt={updatedAt}
        />
        {error && (
          <p role="alert" className="panel error">
            {error}
          </p>
        )}
      </div>

      <div className="side right">
        {resetToken ? (
          <ResetPasswordForm
            token={resetToken}
            onDone={() => {
              window.history.replaceState(null, "", window.location.pathname);
              setResetToken(null);
              tokenStore.clear();
              setLoggedIn(false);
            }}
          />
        ) : loggedIn ? (
          <>
          <Favorites
            favorites={favorites}
            alerts={alerts}
            onFocus={(id) => favStops[id] && setFocus({ ...favStops[id] })}
            picked={pickedStop}
            onPickedChange={setPickedStop}
            onLocate={(lat, lon) =>
              setFocus({ stop_id: "me", code: null, name: "You", latitude: lat, longitude: lon })
            }
            onAdd={async (s, l, m) => {
              await api.addFavorite(s, l, m);
              await loadMine();
            }}
            onDelete={async (id) => {
              await api.deleteFavorite(id);
              await loadMine();
            }}
          />
          <ChangePassword />
          </>
        ) : (
          <LoginForm onLoggedIn={() => setLoggedIn(true)} />
        )}
      </div>
    </div>
  );
}
