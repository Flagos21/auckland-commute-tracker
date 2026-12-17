import hashlib
import json
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, Response

from app.deps import GtfsDep
from app.schemas import Stop
from app.services.gtfs_static import GtfsIndex, StopInfo

router = APIRouter(prefix="/api/stops", tags=["stops"])


def _to_schema(st: StopInfo, index: GtfsIndex, distance: float | None = None) -> Stop:
    return Stop(
        stop_id=st.stop_id,
        code=st.code,
        name=st.name,
        latitude=st.latitude,
        longitude=st.longitude,
        routes=index.stop_routes.get(st.stop_id, []),
        headsigns=index.stop_headsigns.get(st.stop_id, []),
        distance_m=round(distance) if distance is not None else None,
    )


@router.get("/search", response_model=list[Stop])
def search_stops(
    gtfs: GtfsDep,
    q: Annotated[str, Query(min_length=2, max_length=80)],
    limit: Annotated[int, Query(ge=1, le=25)] = 10,
) -> list[Stop]:
    """Find stops by name ("Britomart") or by the number printed on the stop sign."""
    index = gtfs.index
    return [_to_schema(st, index) for st in index.search_stops(q, limit)]


@router.get("/nearby", response_model=list[Stop])
def nearby_stops(
    gtfs: GtfsDep,
    lat: Annotated[float, Query(ge=-90, le=90)],
    lon: Annotated[float, Query(ge=-180, le=180)],
    radius: Annotated[int, Query(ge=50, le=3000)] = 600,
    limit: Annotated[int, Query(ge=1, le=50)] = 15,
) -> list[Stop]:
    """Closest stops to a point, nearest first (for "stops near me" and map clicks)."""
    index = gtfs.index
    return [_to_schema(st, index, d) for st, d in index.stops_near(lat, lon, radius, limit)]


_geojson_cache: dict[int, tuple[str, bytes]] = {}


@router.get("/geojson", response_class=Response)
def all_stops_geojson(gtfs: GtfsDep, request: Request) -> Response:
    """Every stop as compact GeoJSON for the map layer. Cached and served with an ETag."""
    index = gtfs.index
    key = id(index)
    if key not in _geojson_cache:
        _geojson_cache.clear()
        features = [
            {
                "type": "Feature",
                "id": n,
                "geometry": {
                    "type": "Point",
                    "coordinates": [round(st.longitude, 6), round(st.latitude, 6)],
                },
                "properties": {
                    "id": st.stop_id,
                    "name": st.name,
                    "code": st.code or "",
                    "routes": " ".join(index.stop_routes.get(st.stop_id, [])),
                    "towards": " · ".join(index.stop_headsigns.get(st.stop_id, [])[:2]),
                },
            }
            for n, st in enumerate(index.stops)
        ]
        body = json.dumps(
            {"type": "FeatureCollection", "features": features}, separators=(",", ":")
        ).encode()
        _geojson_cache[key] = (hashlib.sha1(body).hexdigest()[:16], body)

    etag, body = _geojson_cache[key]
    headers = {"ETag": f'"{etag}"', "Cache-Control": "public, max-age=3600"}
    if request.headers.get("if-none-match") == f'"{etag}"':
        return Response(status_code=304, headers=headers)
    return Response(body, media_type="application/geo+json", headers=headers)


@router.get("/{stop_id}", response_model=Stop)
def get_stop(stop_id: str, gtfs: GtfsDep) -> Stop:
    index = gtfs.index
    st = index.stops_by_id.get(stop_id)
    if st is None:
        raise HTTPException(404, "Stop not found")
    return _to_schema(st, index)
