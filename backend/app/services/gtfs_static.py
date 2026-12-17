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
import math
import threading
import time
import zipfile
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path

import httpx

from app.config import Settings

log = logging.getLogger("uvicorn.error")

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


def distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Haversine distance in metres."""
    r = 6_371_000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


@dataclass
class GtfsIndex:
    routes: dict[str, RouteInfo] = field(default_factory=dict)
    routes_by_short: dict[str, RouteInfo] = field(default_factory=dict)
    trip_route: dict[str, str] = field(default_factory=dict)
    stops: list[StopInfo] = field(default_factory=list)
    stops_by_id: dict[str, StopInfo] = field(default_factory=dict)
    # What serves each stop, so two stops with the same name (one per side of the road)
    # can be told apart: route numbers, and the destinations ("towards Britomart").
    stop_routes: dict[str, list[str]] = field(default_factory=dict)
    stop_headsigns: dict[str, list[str]] = field(default_factory=dict)

    @classmethod
    def from_tables(
        cls,
        tables: dict[str, list[dict[str, str]]],
        stop_times: Iterable[tuple[str, str]] = (),
    ) -> GtfsIndex:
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
        trip_headsign: dict[str, str] = {}
        for row in tables.get("trips.txt", []):
            idx.trip_route[row["trip_id"]] = row["route_id"]
            if headsign := (row.get("trip_headsign") or "").strip():
                trip_headsign[row["trip_id"]] = headsign
        for row in tables.get("stops.txt", []):
            if (row.get("location_type") or "0").strip() not in ("", "0"):
                continue  # parent stations and entrances: not somewhere you board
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
        idx.stops_by_id = {st.stop_id: st for st in idx.stops}
        idx._index_stop_times(stop_times, trip_headsign)
        return idx

    def _index_stop_times(
        self, stop_times: Iterable[tuple[str, str]], trip_headsign: dict[str, str]
    ) -> None:
        # Many trips share a pattern, so dedupe (trip -> stop) by route+headsign first.
        routes: dict[str, set[str]] = defaultdict(set)
        heads: dict[str, Counter[str]] = defaultdict(Counter)
        trip_key: dict[str, tuple[str | None, str | None]] = {}
        for trip_id, stop_id in stop_times:
            if not trip_id or stop_id not in self.stops_by_id:
                continue
            key = trip_key.get(trip_id)
            if key is None:
                route = self.routes.get(self.trip_route.get(trip_id, ""))
                key = (route.short_name if route else None, trip_headsign.get(trip_id))
                trip_key[trip_id] = key
            short, headsign = key
            if short:
                routes[stop_id].add(short)
            if headsign:
                heads[stop_id][headsign] += 1
        self.stop_routes = {k: sorted(v, key=_route_sort_key) for k, v in routes.items()}
        self.stop_headsigns = {k: [h for h, _ in c.most_common(3)] for k, c in heads.items()}

    def stops_near(
        self, lat: float, lon: float, radius_m: float = 600, limit: int = 15
    ) -> list[tuple[StopInfo, float]]:
        # Cheap bounding box first, exact distance only for candidates.
        dlat = radius_m / 111_000
        dlon = radius_m / (111_000 * max(math.cos(math.radians(lat)), 0.01))
        found = []
        for st in self.stops:
            if abs(st.latitude - lat) <= dlat and abs(st.longitude - lon) <= dlon:
                d = distance_m(lat, lon, st.latitude, st.longitude)
                if d <= radius_m:
                    found.append((st, d))
        return sorted(found, key=lambda x: x[1])[:limit]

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
        exact, starts, contains = [], [], []
        for st in self.stops:
            name = st.name.lower()
            if st.code and st.code.lower() == q:
                exact.append(st)
            elif name.startswith(q):
                starts.append(st)
            elif q in name:
                contains.append(st)
        ordered = exact + sorted(starts, key=lambda st: (st.name, st.code or ""))
        return (ordered + sorted(contains, key=lambda st: st.name))[:limit]


def _route_sort_key(name: str) -> tuple[int, int, str]:
    """Numeric routes first in numeric order (7, 70, 906), then lettered ones (INN, NX1)."""
    return (0, int(name), "") if name.isdigit() else (1, 0, name)


def short_name_of(route_id: str) -> str:
    """``NX1-203`` -> ``NX1``. AT route IDs are ``<short name>-<version>``."""
    return route_id.rsplit("-", 1)[0] if "-" in route_id else route_id


def _read_csv(data: bytes) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))


def _index_from_zip(path: Path) -> GtfsIndex:
    with zipfile.ZipFile(path) as zf:
        names = set(zf.namelist())
        tables = {n: _read_csv(zf.read(n)) for n in _NEEDED if n in names}
        if "stop_times.txt" not in names:
            return GtfsIndex.from_tables(tables)
        # stop_times is by far the biggest file: stream it instead of loading it whole.
        with zf.open("stop_times.txt") as fh:
            return GtfsIndex.from_tables(
                tables, _trip_stop_pairs(io.TextIOWrapper(fh, encoding="utf-8-sig", newline=""))
            )


def _trip_stop_pairs(text: Iterable[str]) -> Iterable[tuple[str, str]]:
    """(trip_id, stop_id) from stop_times.txt; plain csv.reader is ~3x faster than DictReader."""
    reader = csv.reader(text)
    header = next(reader, [])
    try:
        t, s = header.index("trip_id"), header.index("stop_id")
    except ValueError:
        return
    width = max(t, s)
    for row in reader:
        if len(row) > width:
            yield row[t], row[s]


def _index_from_dir(path: Path) -> GtfsIndex:
    tables = {n: _read_csv((path / n).read_bytes()) for n in _NEEDED if (path / n).exists()}
    st = path / "stop_times.txt"
    if not st.exists():
        return GtfsIndex.from_tables(tables)
    with st.open(encoding="utf-8-sig", newline="") as fh:
        return GtfsIndex.from_tables(tables, list(_trip_stop_pairs(fh)))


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
                self._index = self._build_index()
                self._loaded_at = time.monotonic()
                log.warning(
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

    def _build_index(self) -> GtfsIndex:
        if self._settings.use_demo_data:
            return _index_from_dir(SAMPLE_DIR)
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
        return _index_from_zip(cache)
