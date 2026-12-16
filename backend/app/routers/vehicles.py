from typing import Annotated

from fastapi import APIRouter, Query

from app.deps import RealtimeDep
from app.schemas import Vehicle

router = APIRouter(prefix="/api/vehicles", tags=["vehicles"])


@router.get("", response_model=list[Vehicle])
def list_vehicles(
    client: RealtimeDep,
    route_id: Annotated[str | None, Query(max_length=64)] = None,
) -> list[Vehicle]:
    """Live vehicle positions across the Auckland network, optionally filtered by route.

    Upstream failures surface as 503 via the app-level RealtimeUnavailable handler.
    """
    return client.vehicles(route_id=route_id)
