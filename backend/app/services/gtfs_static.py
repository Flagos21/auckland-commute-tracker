"""Static GTFS reference data (routes, stops, trips) for Auckland Transport.

The realtime feed only carries IDs. This module loads the published static GTFS so the API can
show human route numbers, the transport mode and stop names. AT appends a version suffix to
route IDs (``906-203`` becomes ``906-210`` with the next timetable), so lookups that come from
people always go through the short name, never the raw ID.
"""

from __future__ import annotations

import csv
import io
import logging
import threading
import time
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

import httpx

from app.config import Settings

log = logging.getLogger(__name__)

SAMPLE_DIR = Path(__file__).resolve().parent.parent / "sample_data" / "gtfs"

# GTFS route_type -> simplified mode (includes extended HVT codes AT may use).
_MODE_BY_TYPE = {
    "2": "train",
    "100": "train",
    "106": "train",
    "3": "bus",
    "700": "bus",
    "704": "bus",
    "712": "bus",
    "4": "ferry",
    "1000": "ferry",
    "1200": "ferry",
}

_NEEDED = ("routes.txt", "stops.txt", "trips.txt")


@dataclass(frozen=True)
class RouteInfo:
    route_id: str
    short_name: str
    long_name: str | None
    mode: str


@dataclass(frozen=True)
class StopInfo:
    stop_id: str
    code: str | None
    name: str
    latitude: float
    longitude: float


@dataclass
class GtfsIndex:
    routes: dict[str, RouteInfo] = field(default_factory=dict)
    routes_by_short: dict[str, RouteInfo] = field(default_factory=dict)
    trip_route: dict[str, str] = field(default_factory=dict)
    stops: list[StopInfo] = field(default_factory=list)

    @classmethod
    def from_tables(cls, tables: dict[str, list[dict[str, str]]]) -> GtfsIndex:
        idx = cls()
        for row in tables.get("routes.txt", []):
            short = (row.get("route_short_name") or "").strip() or row["route_id"].split("-")[0]
            info = RouteInfo(
                route_id=row["route_id"],
                short_name=short,
                long_name=(row.get("route_long_name") or "").strip() or None,
                mode=_MODE_BY_TYPE.get((row.get("route_type") or "").strip(), "other"),
            )
            idx.routes[info.route_id] = info
            idx.routes_by_short.setdefault(short.upper(), info)
        for row in tables.get("trips.txt", []):
            idx.trip_route[row["trip_id"]] = row["route_id"]
        for row in tables.get("stops.txt", []):
            try:
                lat, lon = float(row["stop_lat"]), float(row["stop_lon"])
            except (KeyError, ValueError):
                continue
            idx.stops.append(
                StopInfo(
                    stop_id=row["stop_id"],
                    code=(row.get("stop_code") or "").strip() or None,
                    name=(row.get("stop_name") or row["stop_id"]).strip(),
                    latitude=lat,
                    longitude=lon,
                )
            )
        return idx

    def route_for(self, route_id: str | None, trip_id: str | None) -> RouteInfo | None:
        if not route_id and trip_id:
            route_id = self.trip_route.get(trip_id)
        if not route_id:
            return None
        if route_id in self.routes:
            return self.routes[route_id]
        # Realtime sometimes lags or leads the static feed by one version suffix.
        return self.routes_by_short.get(short_name_of(route_id).upper())

    def search_stops(self, query: str, limit: int = 10) -> list[StopInfo]:
        q = query.strip().lower()
        if not q:
            return []
        exact = [s for s in self.stops if s.code and s.code.lower() == q]
        starts = [s for s in self.stops if s.name.lower().startswith(q) and s not in exact]
        contains = [
            s for s in self.stops if q in s.name.lower() and s not in exact and s not in starts
        ]
        return (exact + sorted(starts, key=lambda s: s.name) + contains)[:limit]


def short_name_of(route_id: str) -> str:
    """``NX1-203`` -> ``NX1``. AT route IDs are ``<short name>-<version>``."""
    return route_id.rsplit("-", 1)[0] if "-" in route_id else route_id


def _read_csv(data: bytes) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))


def _tables_from_zip(raw: bytes) -> dict[str, list[dict[str, str]]]:
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        names = set(zf.namelist())
        return {n: _read_csv(zf.read(n)) for n in _NEEDED if n in names}


def _tables_from_dir(path: Path) -> dict[str, list[dict[str, str]]]:
    return {n: _read_csv((path / n).read_bytes()) for n in _NEEDED if (path / n).exists()}


class GtfsStatic:
    """Holds the current index; loads in the background and refreshes daily."""

    def __init__(self, settings: Settings, http: httpx.Client | None = None) -> None:
        self._settings = settings
        self._http = http
        self._index = GtfsIndex()
        self._loaded_at = 0.0
        self._lock = threading.Lock()

    @property
    def index(self) -> GtfsIndex:
        if time.monotonic() - self._loaded_at > self._settings.gtfs_refresh_hours * 3600:
            self.load_in_background()
        return self._index

    @property
    def ready(self) -> bool:
        return self._loaded_at > 0

    def load_in_background(self) -> None:
        if self._lock.locked():
            return
        threading.Thread(target=self.load, daemon=True, name="gtfs-loader").start()

    def load(self) -> None:
        with self._lock:
            try:
                tables = self._fetch_tables()
                self._index = GtfsIndex.from_tables(tables)
                self._loaded_at = time.monotonic()
                log.info(
                    "GTFS loaded: %d routes, %d stops, %d trips",
                    len(self._index.routes),
                    len(self._index.stops),
                    len(self._index.trip_route),
                )
            except Exception:  # keep serving the previous index
                log.exception("Could not load static GTFS")
                # Back off before the next attempt instead of retrying on every request.
                self._loaded_at = self._loaded_at or (
                    time.monotonic() - self._settings.gtfs_refresh_hours * 3600 + 300
                )

    def _fetch_tables(self) -> dict[str, list[dict[str, str]]]:
        if self._settings.use_demo_data:
            return _tables_from_dir(SAMPLE_DIR)
        cache = Path(self._settings.gtfs_cache_path)
        fresh = (
            cache.exists()
            and time.time() - cache.stat().st_mtime < self._settings.gtfs_refresh_hours * 3600
        )
        if not fresh:
            http = self._http or httpx.Client(timeout=120.0, follow_redirects=True)
            resp = http.get(self._settings.at_gtfs_url)
            resp.raise_for_status()
            cache.parent.mkdir(parents=True, exist_ok=True)
            cache.write_bytes(resp.content)
        return _tables_from_zip(cache.read_bytes())
