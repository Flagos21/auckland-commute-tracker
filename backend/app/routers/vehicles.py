from collections import Counter
from typing import Annotated, Literal

from fastapi import APIRouter, Query

from app.deps import GtfsDep, RealtimeDep
from app.schemas import Route, Vehicle

router = APIRouter(prefix="/api", tags=["network"])

ModeParam = Literal["bus", "train", "ferry", "other"]


@router.get("/vehicles", response_model=list[Vehicle])
def list_vehicles(
    client: RealtimeDep,
    gtfs: GtfsDep,
    route: Annotated[str | None, Query(max_length=64, description="Route number, e.g. 906")] = None,
    mode: Annotated[list[ModeParam] | None, Query()] = None,
    in_service: Annotated[bool, Query(description="Hide vehicles not running a trip")] = True,
) -> list[Vehicle]:
    """Live vehicle positions across the Auckland network.

    Upstream failures surface as 503 via the app-level RealtimeUnavailable handler.
    """
    return client.vehicles(
        route=route,
        modes=set(mode) if mode else None,
        in_service_only=in_service,
        gtfs=gtfs.index,
    )


@router.get("/routes", response_model=list[Route])
def list_routes(
    client: RealtimeDep,
    gtfs: GtfsDep,
    q: Annotated[str | None, Query(max_length=64)] = None,
    active_only: bool = True,
) -> list[Route]:
    """Routes with the number of vehicles currently running on each, for autocomplete."""
    index = gtfs.index
    live = client.vehicles(in_service_only=True, gtfs=index)
    counts = Counter(v.route_short_name for v in live if v.route_short_name)

    routes: dict[str, Route] = {}
    for info in index.routes.values():
        routes.setdefault(
            info.short_name,
            Route(
                route_id=info.route_id,
                short_name=info.short_name,
                long_name=info.long_name,
                mode=info.mode,  # type: ignore[arg-type]
            ),
        )
    for v in live:  # routes present live but missing from the static feed
        if v.route_short_name and v.route_short_name not in routes:
            routes[v.route_short_name] = Route(
                route_id=v.route_id or v.route_short_name,
                short_name=v.route_short_name,
                mode=v.mode,
            )
    for name, route in routes.items():
        route.active_vehicles = counts.get(name, 0)

    result = list(routes.values())
    if active_only:
        result = [r for r in result if r.active_vehicles]
    if q:
        needle = q.strip().upper()
        result = [
            r
            for r in result
            if r.short_name.upper().startswith(needle) or needle in (r.long_name or "").upper()
        ]
    return sorted(result, key=lambda r: (-r.active_vehicles, r.short_name))
