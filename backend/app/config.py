from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./dev.db"
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24

    # Auckland Transport developer portal: https://dev-portal.at.govt.nz/
    at_api_key: str | None = None
    at_realtime_url: str = "https://api.at.govt.nz/realtime/legacy"
    at_cache_seconds: int = 15
    # Static timetable (routes, stops, trips). Public, no key needed.
    at_gtfs_url: str = "https://gtfs.at.govt.nz/gtfs.zip"
    gtfs_cache_path: str = "./.cache/gtfs.zip"
    gtfs_refresh_hours: int = 24

    # When true (or when no API key is set) the app serves bundled sample data.
    demo_mode: bool = False

    cors_origins: list[str] = ["http://localhost:5173"]

    # Used to build links in emails (password reset).
    frontend_url: str = "http://localhost:5173"
    password_reset_minutes: int = 30

    @property
    def use_demo_data(self) -> bool:
        return self.demo_mode or not self.at_api_key


@lru_cache
def get_settings() -> Settings:
    return Settings()
