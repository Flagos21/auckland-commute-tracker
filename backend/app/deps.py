from functools import lru_cache
from typing import Annotated

from fastapi import Depends

from app.config import get_settings
from app.services.at_realtime import RealtimeClient


@lru_cache
def get_realtime_client() -> RealtimeClient:
    return RealtimeClient(get_settings())


RealtimeDep = Annotated[RealtimeClient, Depends(get_realtime_client)]
