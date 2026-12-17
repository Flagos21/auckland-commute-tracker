"""Client for the Auckland Transport GTFS-Realtime feed.

The AT feed returns GTFS-Realtime as JSON (snake_case field names). Depending on the
endpoint it is either wrapped as ``{"status": "OK", "response": {...}}`` or returned as
a bare ``FeedMessage``. Both shapes are handled here.
"""

from __future__ import annotations

import json
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from app.config import Settings
from app.schemas import StopDelay, Vehicle
from app.services.gtfs_static import GtfsIndex

SAMPLE_FEED = Path(__file__).resolve().parent.parent / "sample_data" / "realtime_sample.json"


class RealtimeUnavailable(RuntimeError):
    """Raised when the upstream feed cannot be fetched or parsed."""


def _entities(feed: dict[str, Any]) -> list[dict[str, Any]]:
    body = feed.get("response", feed)
    entities = body.get("entity") or []
    if not isinstance(entities, list):
        raise RealtimeUnavailable("Unexpected feed shape: 'entity' is not a list")
    return entities


def _as_list(value: Any) -> list[Any]:
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def parse_vehicles(feed: dict[str, Any]) -> list[Vehicle]:
    vehicles: list[Vehicle] = []
    for entity in _entities(feed):
        vp = entity.get("vehicle")
        if not vp:
            continue
        position = vp.get("position") or {}
        if "latitude" not in position or "longitude" not in position:
            continue
        trip = vp.get("trip") or {}
        descriptor = vp.get("vehicle") or {}
        speed = position.get("speed")
        ts = vp.get("timestamp")
        vehicles.append(
            Vehicle(
                vehicle_id=str(descriptor.get("id") or entity.get("id")),
                label=descriptor.get("label"),
                route_id=trip.get("route_id"),
                trip_id=trip.get("trip_id"),
                in_service=bool(trip.get("trip_id") or trip.get("route_id")),
                latitude=float(position["latitude"]),
                longitude=float(position["longitude"]),
                bearing=position.get("bearing"),
                speed_kmh=round(float(speed) * 3.6, 1) if speed is not None else None,
                timestamp=datetime.fromtimestamp(int(ts), UTC) if ts else None,
            )
        )
    return vehicles


def parse_stop_delays(feed: dict[str, Any]) -> list[StopDelay]:
    delays: list[StopDelay] = []
    for entity in _entities(feed):
        tu = entity.get("trip_update")
        if not tu:
            continue
        trip = tu.get("trip") or {}
        for stu in _as_list(tu.get("stop_time_update")):
            event = stu.get("arrival") or stu.get("departure") or {}
            if "delay" not in event or not stu.get("stop_id"):
                continue
            delays.append(
                StopDelay(
                    trip_id=str(trip.get("trip_id")),
                    route_id=trip.get("route_id"),
                    stop_id=str(stu["stop_id"]),
                    delay_seconds=int(event["delay"]),
                )
            )
    return delays


def enrich(vehicles: list[Vehicle], index: GtfsIndex) -> list[Vehicle]:
    """Attach route number, name and mode from the static timetable."""
    for v in vehicles:
        route = index.route_for(v.route_id, v.trip_id)
        if route:
            v.route_short_name = route.short_name
            v.route_long_name = route.long_name
            v.mode = route.mode  # type: ignore[assignment]
        elif v.route_id:
            v.route_short_name = v.route_id.rsplit("-", 1)[0]
    return vehicles


def matches_route(v: Vehicle, query: str) -> bool:
    q = query.strip().upper()
    return q in {(v.route_short_name or "").upper(), (v.route_id or "").upper()}


class RealtimeClient:
    """Fetches the combined realtime feed with a small in-memory cache."""

    def __init__(
        self,
        settings: Settings,
        http: httpx.Client | None = None,
        gtfs: GtfsIndex | None = None,
    ) -> None:
        self._settings = settings
        self._gtfs = gtfs
        self._http = http or httpx.Client(timeout=10.0)
        self._cache: tuple[float, dict[str, Any]] | None = None

    def feed(self) -> dict[str, Any]:
        if self._settings.use_demo_data:
            return json.loads(SAMPLE_FEED.read_text())

        now = time.monotonic()
        if self._cache and now - self._cache[0] < self._settings.at_cache_seconds:
            return self._cache[1]

        try:
            resp = self._http.get(
                self._settings.at_realtime_url,
                headers={
                    "Ocp-Apim-Subscription-Key": self._settings.at_api_key or "",
                    "Accept": "application/json",
                },
            )
            resp.raise_for_status()
            data = resp.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise RealtimeUnavailable(f"Auckland Transport feed unavailable: {exc}") from exc

        self._cache = (now, data)
        return data

    def vehicles(
        self,
        route: str | None = None,
        modes: set[str] | None = None,
        in_service_only: bool = False,
        gtfs: GtfsIndex | None = None,
    ) -> list[Vehicle]:
        vehicles = enrich(parse_vehicles(self.feed()), gtfs or self._gtfs or GtfsIndex())
        if in_service_only:
            vehicles = [v for v in vehicles if v.in_service]
        if modes:
            vehicles = [v for v in vehicles if v.mode in modes]
        if route:
            vehicles = [v for v in vehicles if matches_route(v, route)]
        return vehicles

    def delays_for_stops(self, stop_ids: set[str]) -> list[StopDelay]:
        return [d for d in parse_stop_delays(self.feed()) if d.stop_id in stop_ids]
