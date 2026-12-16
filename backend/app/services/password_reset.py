import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import PasswordResetToken, User


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _aware(dt: datetime) -> datetime:
    # SQLite drops tzinfo; values are always written in UTC.
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def create_token(db: Session, user: User, settings: Settings) -> str:
    """Issue a new token and invalidate any earlier unused ones for this user."""
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
    token = secrets.token_urlsafe(32)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=_hash(token),
            expires_at=datetime.now(UTC) + timedelta(minutes=settings.password_reset_minutes),
        )
    )
    db.commit()
    return token


def consume_token(db: Session, token: str) -> User | None:
    """Return the token's user if the token is valid, marking it used. Otherwise None."""
    row = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == _hash(token)))
    if row is None or row.used_at is not None or _aware(row.expires_at) < datetime.now(UTC):
        return None
    row.used_at = datetime.now(UTC)
    return db.get(User, row.user_id)
