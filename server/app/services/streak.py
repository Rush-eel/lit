from datetime import date, timedelta

from sqlmodel import Session, select

from ..models import ActivityDay, Task
from ..timeutil import local_date


def compute_streak(session: Session, today: date, tz: str = "UTC") -> int:
    active = {a.date for a in session.exec(select(ActivityDay).where(ActivityDay.submissions > 0))}
    active |= {local_date(t.completed_at, tz) for t in session.exec(
        select(Task).where(Task.status == "done", Task.completed_at.is_not(None)))}
    day = today if today in active else today - timedelta(days=1)
    streak = 0
    while day in active:
        streak += 1
        day -= timedelta(days=1)
    return streak
