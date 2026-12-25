from datetime import date, datetime, timedelta

from sqlalchemy import and_, or_
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from ..content import Content, split_ref
from ..models import Plan, Task
from ..planner import ExistingTask, WeeklyPlan, generate_plan, phase_for
from ..planner.schedule import study_dates
from ..store import get_settings
from ..timeutil import local_date, week_start_of
from .journal import catch_up
from .snapshot import build_snapshot, planner_settings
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


def _carry_over(session: Session, plan: Plan, today: date) -> None:
    """Moves last week's most recent unfinished tasks into `plan`; the rest become skipped."""
    prev = _find(session, plan.week_start - timedelta(days=7))
    dates = study_dates(plan.week_start, get_settings(session).study_days, today)
    if prev is None or not dates:
        return
    here = {t.ref for t in week_tasks(session, plan.week_start) if t.ref}
    todo = session.exec(
        # By week as well as by plan: a task can be moved out of the week that planned it. One
        # already moved into this week stays put.
        select(Task).where(Task.status == "todo", Task.date < plan.week_start,
                           or_(Task.plan_id == prev.id,
                               and_(Task.plan_id.is_not(None), Task.date >= prev.week_start)))
        .order_by(Task.date.desc(), Task.id.desc())
    ).all()
    moved = 0
    for t in todo:
        if moved < CARRY_OVER_LIMIT and t.ref not in here:
            t.plan_id, t.date = plan.id, dates[0]
            moved += 1
        else:
            t.status = "skipped"
        session.add(t)
    session.flush()


def _planned_elsewhere(session: Session, content: Content, week_start: date,
                       today: date) -> frozenset[str]:
    """Refs still to do in other weeks from this one on, so no week repeats another's work.

    Repeating resources and the weekly timed set are meant to come back, so they don't count.
    """
    end = week_start + timedelta(days=7)
    refs = session.exec(
        select(Task.ref).where(Task.date >= week_start_of(today), Task.status == "todo",
                               Task.ref.is_not(None), or_(Task.date < week_start, Task.date >= end))
    ).all()

    def repeats(ref: str) -> bool:
        resource = content.resource(split_ref(ref)[0])
        return resource is not None and resource.repeat

    return frozenset(r for r in refs if not repeats(r))


def _generate(session: Session, content: Content, plan: Plan, today: date, now: datetime) -> None:
    elsewhere = _planned_elsewhere(session, content, plan.week_start, today)
    weekly = generate_plan(build_snapshot(session, content, today), plan.week_start,
                           _existing(session, plan.week_start), elsewhere)
    _persist(session, plan, weekly, now)


def _find(session: Session, week_start: date) -> Plan | None:
    return session.exec(select(Plan).where(Plan.week_start == week_start)).first()


def _create_plan(session: Session, content: Content, week_start: date, today: date,
                 now: datetime) -> Plan:
    settings = planner_settings(get_settings(session))
    plan = Plan(week_start=week_start, phase=phase_for(settings, week_start),
                hours_budget=settings.weekly_hours, focus=[], generated_at=now)
    session.add(plan)
    session.flush()
    if week_start <= today:  # planning ahead must leave the current week alone
        _carry_over(session, plan, today)
    _generate(session, content, plan, today, now)
    session.commit()
    session.refresh(plan)
    return plan


def get_or_create_plan(session: Session, content: Content, week_start: date, today: date,
                       now: datetime) -> Plan | None:
    plan = _find(session, week_start)
    if plan is not None:
        made_on = local_date(plan.generated_at, get_settings(session).timezone)
        if made_on < week_start <= today:  # planned ahead, and its week has now begun
            _carry_over(session, plan, today)
            catch_up(session, today, now)
            plan.generated_at = now
            session.add(plan)
            session.commit()
            session.refresh(plan)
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
    existed = _find(session, week_start) is not None
    plan = get_or_create_plan(session, content, week_start, today, now)
    if not existed:
        return plan
    for t in session.exec(select(Task).where(Task.plan_id == plan.id)).all():
        if t.status in ("todo", "skipped") and t.date >= today:
            session.delete(t)
    session.flush()
    _generate(session, content, plan, today, now)
    session.commit()
    session.refresh(plan)
    return plan
