"""The five-minute day: today's planned work moves on, one tiny task takes its place."""
from datetime import date, datetime, timedelta

from sqlmodel import Session, select

from ..content import Content
from ..models import Plan, Problem, Solve, Task
from ..planner.coding import RECALL_PREFIX
from ..planner.schedule import study_dates
from ..store import get_settings
from ..timeutil import week_start_of
from .plans import get_or_create_plan

MINUTES = 5
FALLBACK = "Read one LeetCode editorial and say the idea out loud"


def _movable(session: Session, today: date) -> list[Task]:
    """Open tasks the planner put on today. Tasks the user added themselves stay."""
    return list(session.exec(
        select(Task).where(Task.date == today, Task.status == "todo", Task.plan_id.is_not(None),
                           Task.kind != "custom").order_by(Task.sort_order, Task.id)))


def _tiny_task(session: Session, today: date, now: datetime) -> Task:
    """Recall a problem solved before, a different one each day."""
    solved = session.exec(select(Problem).join(Solve, Solve.slug == Problem.slug)
                          .where(Problem.paid_only.is_(False)).order_by(Problem.slug)).all()
    if not solved:
        return Task(date=today, title=FALLBACK, kind="custom", track="coding",
                    est_minutes=MINUTES, created_at=now)
    p = solved[today.toordinal() % len(solved)]
    return Task(date=today, title=f"{RECALL_PREFIX}{p.title}", kind="lc_problem",
                ref=p.slug, track="coding", est_minutes=MINUTES, created_at=now)


def shorten_day(session: Session, content: Content, today: date, now: datetime) -> dict | None:
    """None when there is nothing on today to move."""
    moving = _movable(session, today)
    if not moving:
        return None
    days = get_settings(session).study_days
    monday = week_start_of(today)
    dates = study_dates(monday, days, today + timedelta(days=1))
    next_week = not dates
    if next_week:
        monday += timedelta(days=7)
        dates = study_dates(monday, days, monday)
    if not dates:
        return None
    load = {d: 0 for d in dates}
    order = {d: 0 for d in dates}
    for t in session.exec(select(Task).where(Task.date.in_(dates), Task.status != "skipped")):
        load[t.date] += t.est_minutes
        order[t.date] = max(order[t.date], t.sort_order + 1)
    first = min(t.sort_order for t in moving)
    moved = []
    for t in moving:
        day = min(dates, key=lambda d: (load[d], d))
        moved.append({"id": t.id, "date": t.date, "sort_order": t.sort_order})
        t.date, t.sort_order = day, order[day]
        load[day] += t.est_minutes
        order[day] += 1
        session.add(t)
    tiny = _tiny_task(session, today, now)
    tiny.sort_order = first
    session.add(tiny)
    session.commit()
    if next_week and session.exec(select(Plan).where(Plan.week_start == monday)).first() is None:
        get_or_create_plan(session, content, monday, today, now)  # fills in around what moved
    session.refresh(tiny)
    return {"task_id": tiny.id, "moved": moved}
