"""Rate limits and the AI spending cap, kept in Postgres (usage_events) so every process shares them.

hit(): call before an expensive action; raises RateLimited (HTTP 429 + Retry-After) past a limit.
record_spend() / over_budget(): what AI calls cost today, so paid models stop at the daily budget."""

import logging
import uuid
from datetime import timedelta

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.models.usage_event import UsageEvent

logger = logging.getLogger(__name__)
HOUR, DAY = timedelta(hours=1), timedelta(days=1)

# action: (most allowed, per window). Sized for a person making videos, not for a script hammering the API.
LIMITS: dict[str, list[tuple[int, timedelta]]] = {
    "generate": [(10, HOUR), (30, DAY)],  # AI scripts: the expensive one
    "render": [(10, HOUR), (40, DAY)],  # CPU minutes on the worker
    "growth": [(30, HOUR)],  # social posts and topic ideas
    "voice_preview": [(40, HOUR)],
    "source": [(20, HOUR)],  # PDF and web page downloads
}

class RateLimited(Exception):
    def __init__(self, message: str, retry_after: int):
        super().__init__(message)
        self.retry_after = retry_after


def _since(window: timedelta):
    return func.now() - window


def hit(db: Session, user_id: uuid.UUID, action: str) -> None:
    """Counts one `action` for the user, or raises RateLimited if that would pass a limit."""
    # One check at a time per user and action, so two parallel requests can't both take the last slot.
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": f"{user_id}:{action}"})
    for most, window in LIMITS[action]:
        times = select(UsageEvent.created_at).where(
            UsageEvent.user_id == user_id, UsageEvent.action == action, UsageEvent.created_at > _since(window))
        count = db.scalar(select(func.count()).select_from(times.subquery()))
        if count >= most:
            oldest = db.scalar(select(func.min(UsageEvent.created_at)).where(
                UsageEvent.user_id == user_id, UsageEvent.action == action, UsageEvent.created_at > _since(window)))
            now = db.scalar(select(func.now()))
            wait = max(1, int((oldest + window - now).total_seconds()) + 1)
            per = "hour" if window == HOUR else "day"
            raise RateLimited(f"You've reached {most} per {per} for this. Try again in {_human(wait)}.", wait)
    db.add(UsageEvent(user_id=user_id, action=action))
    db.commit()


def _human(seconds: int) -> str:
    if seconds < 90:
        return f"{seconds} seconds"
    if seconds < 5400:
        return f"{round(seconds / 60)} minutes"
    return f"{round(seconds / 3600)} hours"


def spent_today(db: Session, user_id: uuid.UUID | None = None) -> float:
    q = select(func.coalesce(func.sum(UsageEvent.cost_usd), 0.0)).where(
        UsageEvent.action == "ai", UsageEvent.created_at > _since(DAY))
    if user_id is not None:
        q = q.where(UsageEvent.user_id == user_id)
    return float(db.scalar(q))


def over_budget(user_id: uuid.UUID | None) -> bool:
    """True once today's paid AI spend reaches DAILY_AI_BUDGET_USD (everyone) or USER_DAILY_AI_BUDGET_USD
    (the current user). Then paid models are skipped and the free ones answer."""
    settings = get_settings()
    with SessionLocal() as db:
        if spent_today(db) >= settings.daily_ai_budget_usd:
            logger.warning("Daily AI budget of $%s reached", settings.daily_ai_budget_usd)
            return True
        return user_id is not None and spent_today(db, user_id) >= settings.user_daily_ai_budget_usd


def record_spend(user_id: uuid.UUID | None, cost_usd: float) -> None:
    if cost_usd <= 0:
        return
    with SessionLocal() as db:
        db.add(UsageEvent(user_id=user_id, action="ai", cost_usd=cost_usd))
        db.commit()
