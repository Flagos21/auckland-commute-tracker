from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    new_password: str = Field(min_length=8, max_length=128)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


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


Mode = Literal["bus", "train", "ferry", "other"]


class Vehicle(BaseModel):
    vehicle_id: str
    label: str | None = None
    route_id: str | None = None
    route_short_name: str | None = None
    route_long_name: str | None = None
    mode: Mode = "other"
    trip_id: str | None = None
    in_service: bool = False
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


class Route(BaseModel):
    route_id: str
    short_name: str
    long_name: str | None = None
    mode: Mode = "other"
    active_vehicles: int = 0


class Stop(BaseModel):
    stop_id: str
    code: str | None = None
    name: str
    latitude: float
    longitude: float
    routes: list[str] = []
    headsigns: list[str] = []
    distance_m: int | None = None
