from datetime import date, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from ..content import Content
from ..models import Plan, Task
from ..planner import ExistingTask, WeeklyPlan, generate_plan, phase_for
from ..planner.schedule import study_dates
from ..timeutil import week_start_of
from .snapshot import build_snapshot
from .views import task_view

CARRY_OVER_LIMIT = 3


def week_tasks(session: Session, week_start: date) -> list[Task]:
    end = week_start + timedelta(days=6)
    return list(session.exec(
        select(Task).where(Task.date >= week_start, Task.date <= end)
        .order_by(Task.date, Task.sort_order, Task.id)
    ).all())


def _existing(session: Session, week_start: date) -> list[ExistingTask]:
    return [
        ExistingTask(date=t.date, kind=t.kind, ref=t.ref, track=t.track,
                     est_minutes=t.est_minutes, status=t.status, is_custom=t.plan_id is None)
        for t in week_tasks(session, week_start) if t.status != "skipped"
    ]


def plan_payload(session: Session, content: Content, plan: Plan) -> dict:
    return {
        "id": plan.id, "week_start": plan.week_start, "phase": plan.phase,
        "hours_budget": plan.hours_budget, "focus": plan.focus,
        "generated_at": plan.generated_at,
        "tasks": [task_view(t, content) for t in week_tasks(session, plan.week_start)],
    }


def _persist(session: Session, plan: Plan, weekly: WeeklyPlan, now: datetime) -> None:
    plan.phase = weekly.phase
    plan.hours_budget = weekly.hours_budget
    plan.focus = [{"track": f.track, "topic_id": f.topic_id, "reason": f.reason}
                  for f in weekly.focus]
    plan.generated_at = now
    session.add(plan)
    next_order: dict[date, int] = {}
    for t in week_tasks(session, plan.week_start):
        next_order[t.date] = max(next_order.get(t.date, 0), t.sort_order + 1)
    for pt in weekly.tasks:
        order = next_order.get(pt.date, 0)
        next_order[pt.date] = order + 1
        session.add(Task(plan_id=plan.id, date=pt.date, title=pt.title, kind=pt.kind,
                         ref=pt.ref, track=pt.track, est_minutes=pt.est_minutes,
                         sort_order=order, created_at=now))


def _carry_over(session: Session, prev: Plan, plan: Plan, first_date: date) -> None:
    todo = session.exec(
        select(Task).where(Task.plan_id == prev.id, Task.status == "todo")
        .order_by(Task.date.desc(), Task.id.desc())
    ).all()
    for t in todo[:CARRY_OVER_LIMIT]:
        t.plan_id, t.date = plan.id, first_date
        session.add(t)
    for t in todo[CARRY_OVER_LIMIT:]:
        t.status = "skipped"
        session.add(t)


def _find(session: Session, week_start: date) -> Plan | None:
    return session.exec(select(Plan).where(Plan.week_start == week_start)).first()


def _create_plan(session: Session, content: Content, week_start: date, today: date,
                 now: datetime) -> Plan:
    snap = build_snapshot(session, content, today)
    plan = Plan(week_start=week_start, phase=phase_for(snap.settings, week_start),
                hours_budget=snap.settings.weekly_hours, focus=[], generated_at=now)
    session.add(plan)
    session.flush()
    dates = study_dates(week_start, snap.settings.study_days, max(week_start, today))
    prev = _find(session, week_start - timedelta(days=7))
    if prev is not None and dates:
        _carry_over(session, prev, plan, dates[0])
        session.flush()
    _persist(session, plan, generate_plan(snap, week_start, _existing(session, week_start)), now)
    session.commit()
    session.refresh(plan)
    return plan


def get_or_create_plan(session: Session, content: Content, week_start: date, today: date,
                       now: datetime) -> Plan | None:
    plan = _find(session, week_start)
    if plan is not None:
        return plan
    if week_start < week_start_of(today):
        return None
    try:
        return _create_plan(session, content, week_start, today, now)
    except IntegrityError:  # another request created this week's plan first: use that one
        session.rollback()
        plan = _find(session, week_start)
        if plan is None:
            raise
        return plan


def regenerate_plan(session: Session, content: Content, week_start: date, today: date,
                    now: datetime) -> Plan:
    plan = _find(session, week_start)
    if plan is None:
        return get_or_create_plan(session, content, week_start, today, now)
    for t in session.exec(select(Task).where(Task.plan_id == plan.id)).all():
        if t.status in ("todo", "skipped") and t.date >= today:
            session.delete(t)
    session.flush()
    snap = build_snapshot(session, content, today)
    _persist(session, plan, generate_plan(snap, week_start, _existing(session, week_start)), now)
    session.commit()
    session.refresh(plan)
    return plan
