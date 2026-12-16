import { useCallback, useEffect, useState } from "react";
import { api, tokenStore, type DelayAlert, type Favorite, type Vehicle } from "./api/client";
import { Favorites } from "./components/Favorites";
import { LoginForm } from "./components/LoginForm";
import { VehicleMap } from "./components/VehicleMap";

const REFRESH_MS = 20_000;

export default function App() {
  const [loggedIn, setLoggedIn] = useState(() => Boolean(tokenStore.get()));
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [routeFilter, setRouteFilter] = useState("");
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [alerts, setAlerts] = useState<DelayAlert[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadVehicles = useCallback(async () => {
    try {
      setVehicles(await api.vehicles(routeFilter || undefined));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load vehicles");
    }
  }, [routeFilter]);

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

  useEffect(() => {
    loadVehicles();
    const id = setInterval(loadVehicles, REFRESH_MS);
    return () => clearInterval(id);
  }, [loadVehicles]);

  useEffect(() => {
    if (!loggedIn) return;
    loadMine();
    const id = setInterval(loadMine, REFRESH_MS);
    return () => clearInterval(id);
  }, [loggedIn, loadMine]);

  return (
    <div className="layout">
      <header>
        <h1>Auckland Commute Tracker</h1>
        {loggedIn && (
          <button
            className="link"
            onClick={() => {
              tokenStore.clear();
              setLoggedIn(false);
            }}
          >
            Sign out
          </button>
        )}
      </header>
      <main>
        <section className="map-panel">
          <div className="toolbar">
            <input
              placeholder="Filter by route (e.g. NX1-203)"
              value={routeFilter}
              onChange={(e) => setRouteFilter(e.target.value)}
            />
            <span className="muted">{vehicles.length} vehicles live</span>
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <VehicleMap vehicles={vehicles} />
        </section>
        <aside>
          {loggedIn ? (
            <Favorites
              favorites={favorites}
              alerts={alerts}
              onAdd={async (s, l, m) => {
                await api.addFavorite(s, l, m);
                await loadMine();
              }}
              onDelete={async (id) => {
                await api.deleteFavorite(id);
                await loadMine();
              }}
            />
          ) : (
            <LoginForm onLoggedIn={() => setLoggedIn(true)} />
          )}
        </aside>
      </main>
    </div>
  );
}
