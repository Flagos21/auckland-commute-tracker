from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import RealtimeDep
from app.models import FavoriteStop, User
from app.schemas import DelayAlert, FavoriteCreate, FavoriteOut, FavoriteUpdate
from app.security import CurrentUser, DbSession

router = APIRouter(prefix="/api/favorites", tags=["favorites"])


def _get_owned(fav_id: int, user: User, db: Session) -> FavoriteStop:
    fav = db.get(FavoriteStop, fav_id)
    if fav is None or fav.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Favorite not found")
    return fav


@router.get("", response_model=list[FavoriteOut])
def list_favorites(user: CurrentUser, db: DbSession) -> list[FavoriteStop]:
    stmt = select(FavoriteStop).where(FavoriteStop.user_id == user.id).order_by(FavoriteStop.id)
    return list(db.scalars(stmt))


@router.post("", response_model=FavoriteOut, status_code=status.HTTP_201_CREATED)
def add_favorite(
    body: FavoriteCreate,
    user: CurrentUser,
    db: DbSession,
) -> FavoriteStop:
    exists = db.scalar(
        select(FavoriteStop).where(
            FavoriteStop.user_id == user.id, FavoriteStop.stop_id == body.stop_id
        )
    )
    if exists:
        raise HTTPException(status.HTTP_409_CONFLICT, "Stop already saved")
    fav = FavoriteStop(user_id=user.id, **body.model_dump())
    db.add(fav)
    db.commit()
    return fav


@router.patch("/{fav_id}", response_model=FavoriteOut)
def update_favorite(
    fav_id: int,
    body: FavoriteUpdate,
    user: CurrentUser,
    db: DbSession,
) -> FavoriteStop:
    fav = _get_owned(fav_id, user, db)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(fav, field, value)
    db.commit()
    return fav


@router.delete("/{fav_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_favorite(fav_id: int, user: CurrentUser, db: DbSession) -> Response:
    db.delete(_get_owned(fav_id, user, db))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/alerts", response_model=list[DelayAlert])
def delay_alerts(
    user: CurrentUser,
    db: DbSession,
    client: RealtimeDep,
) -> list[DelayAlert]:
    """Delays at the user's saved stops that exceed each stop's alert threshold."""
    favorites = list(db.scalars(select(FavoriteStop).where(FavoriteStop.user_id == user.id)))
    if not favorites:
        return []
    delays = client.delays_for_stops({f.stop_id for f in favorites})
    alerts: list[DelayAlert] = []
    for fav in favorites:
        over = [
            d
            for d in delays
            if d.stop_id == fav.stop_id and d.delay_seconds >= fav.delay_alert_minutes * 60
        ]
        if over:
            alerts.append(
                DelayAlert(
                    favorite_id=fav.id,
                    stop_id=fav.stop_id,
                    label=fav.label,
                    threshold_minutes=fav.delay_alert_minutes,
                    delays=sorted(over, key=lambda d: -d.delay_seconds),
                )
            )
    return alerts
