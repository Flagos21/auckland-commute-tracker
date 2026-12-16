import {
  LngLatBounds,
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type ExpressionSpecification,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import type { Stop, Vehicle } from "../api/client";
import { MODE_COLORS, MODE_LABELS, secondsAgo, toFeatureCollection, type Mode } from "../lib/vehicles";

// MapLibre 6 loads its worker from a separate file; point it at the copy Vite emits.
setWorkerUrl(workerUrl);

const AUCKLAND: [number, number] = [174.7633, -36.8485];
const HOME = { center: AUCKLAND, zoom: 11.5 };
// The AT network: Wellsford in the north to Pukekohe in the south, Waiheke to the west coast.
const AUCKLAND_REGION: [[number, number], [number, number]] = [
  [173.9, -37.55],
  [175.75, -36.05],
];
const STYLES = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;
export type MapTheme = keyof typeof STYLES;

/** Used if the basemap can't be reached, so live vehicles still render. */
const FALLBACK_STYLE = {
  version: 8 as const,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {},
  layers: [{ id: "bg", type: "background" as const, paint: { "background-color": "#0b1220" } }],
};

const colorByMode: ExpressionSpecification = [
  "match",
  ["get", "mode"],
  "bus",
  MODE_COLORS.bus,
  "train",
  MODE_COLORS.train,
  "ferry",
  MODE_COLORS.ferry,
  MODE_COLORS.other,
];

interface Props {
  vehicles: Vehicle[];
  stops: Stop[];
  theme: MapTheme;
  is3d: boolean;
  /** Changes whenever the map should zoom to fit the current vehicles (e.g. a route was picked). */
  fitKey: string;
  focus: Stop | null;
  /** Increment to fly back to the Auckland overview. */
  homeKey: number;
  canSave: boolean;
  /** "Save this stop" in a stop's popup. */
  onSaveStop: (stop: Stop) => void;
}

/** White arrow drawn on a canvas, tinted per vehicle through SDF. */
function arrowImage(size = 32) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.moveTo(size / 2, 2);
  ctx.lineTo(size - 6, size - 6);
  ctx.lineTo(size / 2, size - 11);
  ctx.lineTo(6, size - 6);
  ctx.closePath();
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

function popupContent(props: Record<string, unknown>): HTMLElement {
  const el = document.createElement("div");
  el.className = "popup";
  const title = document.createElement("strong");
  const mode = props.mode as Mode;
  title.textContent = props.route ? `${MODE_LABELS[mode]} ${props.route}` : "Not in service";
  title.style.color = MODE_COLORS[mode];
  el.append(title);
  const lines = [
    props.routeName as string,
    `Vehicle ${props.label}`,
    (props.speed as number) >= 0 ? `${props.speed} km/h` : "",
  ];
  const age = secondsAgo(props.timestamp as string);
  if (age != null) lines.push(age < 90 ? `Updated ${age}s ago` : `Updated ${Math.round(age / 60)} min ago`);
  for (const text of lines.filter(Boolean)) {
    const p = document.createElement("div");
    p.textContent = text;
    el.append(p);
  }
  return el;
}

function stopPopupContent(
  props: Record<string, unknown>,
  canSave: boolean,
  onSave: () => void,
): HTMLElement {
  const el = document.createElement("div");
  el.className = "popup";
  const title = document.createElement("strong");
  title.textContent = String(props.name);
  el.append(title);
  const meta = document.createElement("div");
  meta.textContent = props.code ? `Stop ${props.code}` : "Stop";
  el.append(meta);
  if (props.towards) {
    const t = document.createElement("div");
    t.className = "towards";
    t.textContent = `towards ${props.towards}`;
    el.append(t);
  }
  const routes = String(props.routes || "").split(" ").filter(Boolean);
  if (routes.length) {
    const r = document.createElement("div");
    r.className = "routes";
    for (const name of routes.slice(0, 12)) {
      const pill = document.createElement("span");
      pill.textContent = name;
      r.append(pill);
    }
    if (routes.length > 12) r.append(` +${routes.length - 12}`);
    el.append(r);
  }
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "save";
  btn.textContent = canSave ? "Save this stop" : "Sign in to save stops";
  btn.disabled = !canSave;
  btn.addEventListener("click", onSave);
  el.append(btn);
  return el;
}

function addOverlay(map: MapLibreMap) {
  // 3D buildings from the basemap's own vector tiles, if the style doesn't already extrude them.
  const vector = Object.entries(map.getStyle().sources).find(([, s]) => s.type === "vector")?.[0];
  if (vector && !map.getLayer("act-buildings-3d")) {
    const firstSymbol = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
    map.addLayer(
      {
        id: "act-buildings-3d",
        type: "fill-extrusion",
        source: vector,
        "source-layer": "building",
        minzoom: 13,
        paint: {
          "fill-extrusion-color": map.getStyle().name?.toLowerCase().includes("dark")
            ? "#2a2f3a"
            : "#d9dde3",
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.75,
        },
      },
      firstSymbol,
    );
  }

  if (!map.hasImage("act-arrow")) map.addImage("act-arrow", arrowImage(), { sdf: true });

  // Every stop in the network, only drawn once zoomed in to street level.
  map.addSource("act-allstops", {
    type: "geojson",
    data: `${window.location.origin}/api/stops/geojson`,
  });
  map.addLayer({
    id: "act-allstops",
    type: "circle",
    source: "act-allstops",
    minzoom: 14,
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 3, 17, 7],
      "circle-color": "#e5e7eb",
      "circle-stroke-color": "#374151",
      "circle-stroke-width": 1.5,
      "circle-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0.5, 15, 1],
    },
  });
  map.addLayer({
    id: "act-allstops-label",
    type: "symbol",
    source: "act-allstops",
    minzoom: 16,
    layout: {
      "text-field": ["get", "name"],
      "text-size": 11,
      "text-offset": [0, 1.2],
      "text-anchor": "top",
      "text-font": ["Noto Sans Regular"],
      "text-optional": true,
    },
    paint: { "text-color": "#9ca3af", "text-halo-color": "#111827", "text-halo-width": 1 },
  });

  map.addSource("act-stops", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id: "act-stops",
    type: "circle",
    source: "act-stops",
    paint: {
      "circle-radius": 9,
      "circle-color": "#facc15",
      "circle-stroke-color": "#111827",
      "circle-stroke-width": 2,
      "circle-pitch-alignment": "map",
    },
  });

  map.addSource("act-vehicles", {
    type: "geojson",
    data: { type: "FeatureCollection", features: [] },
  });
  map.addLayer({
    id: "act-vehicles-glow",
    type: "circle",
    source: "act-vehicles",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 5, 13, 11, 16, 18],
      "circle-color": colorByMode,
      "circle-opacity": 0.22,
      "circle-blur": 0.6,
      "circle-pitch-alignment": "viewport",
    },
  });
  map.addLayer({
    id: "act-vehicles",
    type: "circle",
    source: "act-vehicles",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 3.5, 13, 6.5, 16, 10],
      "circle-color": colorByMode,
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 14, 1.5],
      // keep dots round and readable when the camera is tilted
      "circle-pitch-alignment": "viewport",
    },
  });
  map.addLayer({
    id: "act-vehicles-heading",
    type: "symbol",
    source: "act-vehicles",
    minzoom: 13,
    filter: ["==", ["get", "hasBearing"], true],
    layout: {
      "icon-image": "act-arrow",
      "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.35, 16, 0.6],
      "icon-rotate": ["get", "bearing"],
      "icon-rotation-alignment": "map",
      "icon-pitch-alignment": "map",
      "icon-allow-overlap": true,
    },
    paint: { "icon-color": "#ffffff" },
  });
  map.addLayer({
    id: "act-vehicles-label",
    type: "symbol",
    source: "act-vehicles",
    minzoom: 14,
    layout: {
      "text-field": ["get", "route"],
      "text-size": 11,
      "text-offset": [0, 1.4],
      "text-font": ["Noto Sans Bold"],
      "text-allow-overlap": false,
    },
    paint: {
      "text-color": colorByMode,
      "text-halo-color": "#ffffff",
      "text-halo-width": 1.5,
    },
  });
}

export function LiveMap({
  vehicles,
  stops,
  theme,
  is3d,
  fitKey,
  focus,
  homeKey,
  canSave,
  onSaveStop,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [styleReady, setStyleReady] = useState(0);
  const latest = useRef({ vehicles, stops });
  latest.current = { vehicles, stops };
  const callbacks = useRef({ canSave, onSaveStop });
  callbacks.current = { canSave, onSaveStop };

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    const map = new MapLibreMap({
      container: container.current,
      style: STYLES[theme],
      ...HOME,
      minZoom: 8,
      maxBounds: AUCKLAND_REGION,
      renderWorldCopies: false,
      pitch: is3d ? 55 : 0,
      bearing: is3d ? -17 : 0,
      maxPitch: 75,
      canvasContextAttributes: { antialias: true },
    });
    map.addControl(new NavigationControl({ visualizePitch: true }), "bottom-right");
    let styleLoaded = false;
    map.on("style.load", () => {
      styleLoaded = true;
      addOverlay(map);
      setStyleReady((n) => n + 1);
    });
    map.on("error", () => {
      if (!styleLoaded) {
        styleLoaded = true;
        map.setStyle(FALLBACK_STYLE);
      }
    });

    const popup = new Popup({ closeButton: false, offset: 12, maxWidth: "260px" });
    map.on("click", "act-vehicles", (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f || f.geometry.type !== "Point") return;
      popup
        .setLngLat(f.geometry.coordinates as [number, number])
        .setDOMContent(popupContent(f.properties))
        .addTo(map);
    });
    map.on("click", "act-allstops", (e: MapLayerMouseEvent) => {
      // A vehicle on top of a stop wins.
      if (map.queryRenderedFeatures(e.point, { layers: ["act-vehicles"] }).length) return;
      const f = e.features?.[0];
      if (!f || f.geometry.type !== "Point") return;
      const [lon, lat] = f.geometry.coordinates as [number, number];
      const p = f.properties;
      const stop: Stop = {
        stop_id: String(p.id),
        code: p.code ? String(p.code) : null,
        name: String(p.name),
        latitude: lat,
        longitude: lon,
        routes: String(p.routes || "").split(" ").filter(Boolean),
        headsigns: String(p.towards || "").split(" · ").filter(Boolean),
      };
      popup
        .setLngLat([lon, lat])
        .setDOMContent(
          stopPopupContent(p, callbacks.current.canSave, () => {
            callbacks.current.onSaveStop(stop);
            popup.remove();
          }),
        )
        .addTo(map);
    });
    for (const layer of ["act-vehicles", "act-allstops"]) {
      map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
    }

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Theme switch reloads the style; overlay is re-added on style.load.
  const firstTheme = useRef(theme);
  useEffect(() => {
    if (theme === firstTheme.current) return;
    firstTheme.current = theme;
    mapRef.current?.setStyle(STYLES[theme]);
  }, [theme]);

  useEffect(() => {
    mapRef.current?.easeTo({ pitch: is3d ? 55 : 0, bearing: is3d ? -17 : 0, duration: 800 });
  }, [is3d]);

  // Push data to the GPU without re-rendering React components.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const src = map.getSource("act-vehicles");
    if (src && "setData" in src) (src as { setData: (d: unknown) => void }).setData(toFeatureCollection(vehicles));
  }, [vehicles, styleReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const src = map.getSource("act-stops");
    if (src && "setData" in src)
      (src as { setData: (d: unknown) => void }).setData({
        type: "FeatureCollection",
        features: stops.map((s) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [s.longitude, s.latitude] },
          properties: { name: s.name },
        })),
      });
  }, [stops, styleReady]);

  useEffect(() => {
    const map = mapRef.current;
    const vs = latest.current.vehicles;
    if (!map || !fitKey || vs.length === 0) return;
    const bounds = new LngLatBounds();
    for (const v of vs) bounds.extend([v.longitude, v.latitude]);
    map.fitBounds(bounds, { padding: 80, maxZoom: 15, duration: 1000 });
  }, [fitKey]);

  useEffect(() => {
    if (focus) mapRef.current?.flyTo({ center: [focus.longitude, focus.latitude], zoom: 16 });
  }, [focus]);

  useEffect(() => {
    if (homeKey)
      mapRef.current?.flyTo({ ...HOME, pitch: is3d ? 55 : 0, bearing: is3d ? -17 : 0 });
    // is3d is read, not watched: toggling 3D shouldn't fly home.
  }, [homeKey]);

  return <div ref={container} className="map" aria-label="Live vehicle map" />;
}
