from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from ..auth import require_auth
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..models import SyncRun, Task
from ..planner import phase_for
from ..services.snapshot import planner_settings
from ..services.streak import compute_streak
from ..services.views import task_view
from ..store import get_settings
from ..timeutil import local_date, week_start_of

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


@router.get("/today")
def today_view(session: Session = Depends(get_session), content=Depends(get_content_dep),
               now=Depends(get_now)) -> dict:
    s = get_settings(session)
    today = local_date(now, s.timezone)
    tasks = session.exec(select(Task).where(Task.date == today)
                         .order_by(Task.sort_order, Task.id)).all()
    days_until = (s.contest_date - today).days if s.contest_date and s.contest_date >= today \
        else None
    return {
        "date": today,
        "phase": phase_for(planner_settings(s), week_start_of(today)),
        "days_until_contest": days_until,
        "streak": compute_streak(session, today, s.timezone),
        "tasks": [task_view(t, content) for t in tasks],
        "last_sync": session.exec(select(SyncRun).order_by(SyncRun.id.desc())).first(),
    }
