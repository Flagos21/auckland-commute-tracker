export interface Vehicle {
  vehicle_id: string;
  label: string | null;
  route_id: string | null;
  route_short_name: string | null;
  route_long_name: string | null;
  mode: "bus" | "train" | "ferry" | "other";
  trip_id: string | null;
  in_service: boolean;
  latitude: number;
  longitude: number;
  bearing: number | null;
  speed_kmh: number | null;
  timestamp: string | null;
}

export interface Route {
  route_id: string;
  short_name: string;
  long_name: string | null;
  mode: Vehicle["mode"];
  active_vehicles: number;
}

export interface Stop {
  stop_id: string;
  code: string | null;
  name: string;
  latitude: number;
  longitude: number;
  routes?: string[];
  headsigns?: string[];
  distance_m?: number | null;
}

export interface Favorite {
  id: number;
  stop_id: string;
  label: string;
  delay_alert_minutes: number;
}

export interface StopDelay {
  trip_id: string;
  route_id: string | null;
  stop_id: string;
  delay_seconds: number;
}

export interface DelayAlert {
  favorite_id: number;
  stop_id: string;
  label: string;
  threshold_minutes: number;
  delays: StopDelay[];
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const TOKEN_KEY = "act.token";

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && typeof init.body === "string") headers.set("Content-Type", "application/json");

  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail = typeof body.detail === "string" ? body.detail : res.statusText;
    throw new ApiError(res.status, detail);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const api = {
  register: (email: string, password: string) =>
    request("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password }) }),

  login: async (email: string, password: string) => {
    const form = new URLSearchParams({ username: email, password });
    const { access_token } = await request<{ access_token: string }>("/api/auth/token", {
      method: "POST",
      body: form,
    });
    tokenStore.set(access_token);
  },

  requestPasswordReset: (email: string) =>
    request<{ detail: string }>("/api/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  confirmPasswordReset: (token: string, new_password: string) =>
    request<void>("/api/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ token, new_password }),
    }),
  changePassword: (current_password: string, new_password: string) =>
    request<void>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),
  me: () => request<{ id: number; email: string }>("/api/auth/me"),
  vehicles: (includeOutOfService = false) =>
    request<Vehicle[]>(`/api/vehicles?in_service=${includeOutOfService ? "false" : "true"}`),
  routes: () => request<Route[]>("/api/routes"),
  searchStops: (q: string, signal?: AbortSignal) =>
    request<Stop[]>(`/api/stops/search?q=${encodeURIComponent(q)}`, { signal }),
  nearbyStops: (lat: number, lon: number, radius = 1000) =>
    request<Stop[]>(`/api/stops/nearby?lat=${lat}&lon=${lon}&radius=${radius}`),
  stop: (id: string) => request<Stop>(`/api/stops/${encodeURIComponent(id)}`),
  favorites: () => request<Favorite[]>("/api/favorites"),
  addFavorite: (stop_id: string, label: string, delay_alert_minutes: number) =>
    request<Favorite>("/api/favorites", {
      method: "POST",
      body: JSON.stringify({ stop_id, label, delay_alert_minutes }),
    }),
  deleteFavorite: (id: number) => request<void>(`/api/favorites/${id}`, { method: "DELETE" }),
  alerts: () => request<DelayAlert[]>("/api/favorites/alerts"),
};
