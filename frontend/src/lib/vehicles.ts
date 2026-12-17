import type { Vehicle } from "../api/client";

export type Mode = Vehicle["mode"];
export const MODES: Mode[] = ["bus", "train", "ferry", "other"];

export const MODE_COLORS: Record<Mode, string> = {
  bus: "#3b82f6",
  train: "#f97316",
  ferry: "#14b8a6",
  other: "#9ca3af",
};

export const MODE_LABELS: Record<Mode, string> = {
  bus: "Bus",
  train: "Train",
  ferry: "Ferry",
  other: "Other",
};

export interface VehicleFilter {
  modes: Set<Mode>;
  route: string;
}

export function matchesRoute(v: Vehicle, route: string): boolean {
  const q = route.trim().toUpperCase();
  if (!q) return true;
  return (v.route_short_name ?? "").toUpperCase() === q || (v.route_id ?? "").toUpperCase() === q;
}

export function filterVehicles(vehicles: Vehicle[], filter: VehicleFilter): Vehicle[] {
  return vehicles.filter((v) => filter.modes.has(v.mode) && matchesRoute(v, filter.route));
}

export function countByMode(vehicles: Vehicle[]): Record<Mode, number> {
  const counts: Record<Mode, number> = { bus: 0, train: 0, ferry: 0, other: 0 };
  for (const v of vehicles) counts[v.mode] += 1;
  return counts;
}

export function toFeatureCollection(vehicles: Vehicle[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: vehicles.map((v) => ({
      type: "Feature",
      id: v.vehicle_id,
      geometry: { type: "Point", coordinates: [v.longitude, v.latitude] },
      properties: {
        id: v.vehicle_id,
        route: v.route_short_name ?? "",
        routeName: v.route_long_name ?? "",
        mode: v.mode,
        label: v.label ?? v.vehicle_id,
        bearing: v.bearing ?? 0,
        hasBearing: v.bearing != null,
        speed: v.speed_kmh ?? -1,
        inService: v.in_service,
        timestamp: v.timestamp ?? "",
      },
    })),
  };
}

export function secondsAgo(iso: string, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.max(0, Math.round((now - t) / 1000));
}
