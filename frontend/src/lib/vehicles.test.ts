import { describe, expect, it } from "vitest";
import type { Vehicle } from "../api/client";
import { countByMode, filterVehicles, secondsAgo, toFeatureCollection } from "./vehicles";

const v = (over: Partial<Vehicle>): Vehicle => ({
  vehicle_id: "1",
  label: null,
  route_id: null,
  route_short_name: null,
  route_long_name: null,
  mode: "bus",
  trip_id: null,
  in_service: true,
  latitude: -36.8,
  longitude: 174.7,
  bearing: null,
  speed_kmh: null,
  timestamp: null,
  ...over,
});

const fleet = [
  v({ vehicle_id: "a", route_short_name: "906", route_id: "906-210" }),
  v({ vehicle_id: "b", route_short_name: "NX1", route_id: "NX1-209" }),
  v({ vehicle_id: "c", mode: "train", route_short_name: "WEST" }),
  v({ vehicle_id: "d", mode: "ferry", route_short_name: "DEV" }),
];

describe("filterVehicles", () => {
  it("filters by route number regardless of case or version suffix", () => {
    const out = filterVehicles(fleet, { modes: new Set(["bus", "train", "ferry"]), route: "nx1" });
    expect(out.map((x) => x.vehicle_id)).toEqual(["b"]);
    const byId = filterVehicles(fleet, { modes: new Set(["bus"]), route: "906-210" });
    expect(byId.map((x) => x.vehicle_id)).toEqual(["a"]);
  });

  it("filters by mode", () => {
    const out = filterVehicles(fleet, { modes: new Set(["train", "ferry"]), route: "" });
    expect(out.map((x) => x.vehicle_id)).toEqual(["c", "d"]);
  });
});

describe("helpers", () => {
  it("counts by mode", () => {
    expect(countByMode(fleet)).toEqual({ bus: 2, train: 1, ferry: 1, other: 0 });
  });

  it("builds GeoJSON with lon/lat order", () => {
    const fc = toFeatureCollection([v({ latitude: -36.9, longitude: 174.8, bearing: 90 })]);
    expect(fc.features[0].geometry.coordinates).toEqual([174.8, -36.9]);
    expect(fc.features[0].properties?.hasBearing).toBe(true);
  });

  it("computes age of a position", () => {
    expect(secondsAgo("2026-01-01T00:00:10Z", Date.parse("2026-01-01T00:00:40Z"))).toBe(30);
    expect(secondsAgo("")).toBeNull();
  });
});
