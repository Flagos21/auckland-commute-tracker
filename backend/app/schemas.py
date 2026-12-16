from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class FavoriteCreate(BaseModel):
    stop_id: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=120)
    delay_alert_minutes: int = Field(default=5, ge=1, le=60)


class FavoriteUpdate(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=120)
    delay_alert_minutes: int | None = Field(default=None, ge=1, le=60)


class FavoriteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    stop_id: str
    label: str
    delay_alert_minutes: int


class Vehicle(BaseModel):
    vehicle_id: str
    label: str | None = None
    route_id: str | None = None
    trip_id: str | None = None
    latitude: float
    longitude: float
    bearing: float | None = None
    speed_kmh: float | None = None
    timestamp: datetime | None = None


class StopDelay(BaseModel):
    trip_id: str
    route_id: str | None
    stop_id: str
    delay_seconds: int


class DelayAlert(BaseModel):
    favorite_id: int
    stop_id: str
    label: str
    threshold_minutes: int
    delays: list[StopDelay]
