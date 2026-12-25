from collections import Counter
from datetime import date

from sqlalchemy import func
from sqlmodel import Session, select

from ..content import Content
from ..models import AppSettings, Problem, ResourceDone, Solve, Task, TopicProgress, TopicStat
from ..planner import PlannerSettings, ProblemInfo, Snapshot, SolveInfo
from ..store import get_settings
from .journal import review_dates


def planner_settings(s: AppSettings) -> PlannerSettings:
    return PlannerSettings(weekly_hours=s.weekly_hours, study_days=tuple(s.study_days),
                           contest_date=s.contest_date, phase2_start_date=s.phase2_start_date)


def latest_tag_solved(session: Session) -> dict[str, int]:
    latest = session.exec(select(func.max(TopicStat.date))).one()
    if latest is None:
        return {}
    rows = session.exec(select(TopicStat).where(TopicStat.date == latest))
    return {r.tag_slug: r.solved for r in rows}


def build_snapshot(session: Session, content: Content, today: date) -> Snapshot:
    problems = {
        p.slug: ProblemInfo(slug=p.slug, title=p.title, difficulty=p.difficulty,
                            tags=tuple(p.tags), paid_only=p.paid_only, ac_rate=p.ac_rate)
        for p in session.exec(select(Problem))
    }
    # A review ticked off here counts, even if it was never submitted again on LeetCode.
    ticked = {ref: at for ref, at in session.exec(
        select(Task.ref, func.max(Task.completed_at)).where(
            Task.kind == "lc_problem", Task.status == "done", Task.completed_at.is_not(None))
        .group_by(Task.ref))}
    solves = {
        s.slug: SolveInfo(slug=s.slug, first_solved_at=s.first_solved_at,
                          last_solved_at=max(s.last_solved_at, ticked.get(s.slug, s.last_solved_at)))
        for s in session.exec(select(Solve))
    }
    return Snapshot(
        settings=planner_settings(get_settings(session)), content=content, problems=problems,
        solves=solves, tag_solved=latest_tag_solved(session),
        topic_status={tp.topic_id: tp.status for tp in session.exec(select(TopicProgress))},
        resources_done=frozenset(r.resource_id for r in session.exec(select(ResourceDone))),
        today=today, reviews=review_dates(session),
        sessions_done=Counter(session.exec(
            select(Task.ref).where(Task.status == "done", Task.ref.contains("#")))),
    )
