from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.db import Base, engine
from app.deps import get_gtfs
from app.routers import auth, favorites, stops, vehicles
from app.services.at_realtime import RealtimeUnavailable


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Simple bootstrap; swap for Alembic migrations once the schema settles.
    Base.metadata.create_all(engine)
    get_gtfs().load_in_background()  # timetable download can take a while; don't block startup
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Auckland Commute Tracker", version="0.1.0", lifespan=lifespan)
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RealtimeUnavailable)
    async def _realtime_down(_: Request, exc: RealtimeUnavailable) -> JSONResponse:
        return JSONResponse(status_code=503, content={"detail": str(exc)})

    @app.get("/api/health", tags=["meta"])
    def health() -> dict[str, str | bool]:
        return {
            "status": "ok",
            "demo_data": settings.use_demo_data,
            "timetable_loaded": get_gtfs().ready,
        }

    app.include_router(auth.router)
    app.include_router(favorites.router)
    app.include_router(vehicles.router)
    app.include_router(stops.router)
    return app


app = create_app()
