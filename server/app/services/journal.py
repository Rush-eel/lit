"""The problem journal, and the reviews it puts into the plan."""
from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlmodel import Session, col, select

from ..content import Content
from ..models import Attempt, Plan, Problem, Solve, Task
from ..planner.coding import RECALL_PREFIX, REVIEW_MINUTES, REVIEW_PREFIX
from ..planner.reviews import next_review
from ..planner.schedule import study_dates
from ..store import get_settings
from ..timeutil import local_date, week_start_of

CATCH_UP = 5  # overdue reviews put into a week that was planned ahead
UNWRITTEN = 12  # solved problems without an entry to suggest
SLACK = 2  # days a review may wait for a lighter day


def attempts_by_slug(session: Session, slug: str | None = None) -> dict[str, list[Attempt]]:
    query = select(Attempt).order_by(col(Attempt.date), col(Attempt.id))
    if slug is not None:
        query = query.where(Attempt.slug == slug)
    out: dict[str, list[Attempt]] = defaultdict(list)
    for a in session.exec(query):
        out[a.slug].append(a)
    return out


def practice_days(session: Session, tz: str) -> dict[str, set[date]]:
    """Days each problem was finished, from ticked-off tasks and LeetCode's latest solve.

    A five-minute recall isn't solving it again, and finishing it the day an entry was
    written is the sitting that entry describes, whichever day it is dated.
    """
    written = {(slug, local_date(at, tz))
               for slug, at in session.exec(select(Attempt.slug, Attempt.created_at))}
    days: dict[str, set[date]] = defaultdict(set)
    for ref, at in session.exec(select(Task.ref, Task.completed_at).where(
            Task.kind == "lc_problem", Task.status == "done", col(Task.completed_at).is_not(None),
            ~col(Task.title).startswith(RECALL_PREFIX))):
        if ref and (ref, local_date(at, tz)) not in written:
            days[ref].add(local_date(at, tz))
    for s in session.exec(select(Solve).where(Solve.source == "sync")):
        day = local_date(s.last_solved_at, tz)
        if (s.slug, day) not in written:
            days[s.slug].add(day)
    return days


def review_dates(session: Session, slug: str | None = None) -> dict[str, date]:
    """When each problem in the journal is next due.

    Finishing it again without writing an entry counts as solving it cleanly.
    """
    done = practice_days(session, get_settings(session).timezone)
    out = {}
    for s, attempts in attempts_by_slug(session, slug).items():
        history = [(a.date, a.outcome) for a in attempts]
        later = sorted(d for d in done.get(s, ()) if d > history[-1][0])
        out[s] = next_review(history + [(d, "solved") for d in later])
    return out


def settle_tasks(session: Session, slug: str, outcome: str, today: date, now: datetime) -> None:
    """Writing today's entry finishes the task it is about."""
    for t in session.exec(select(Task).where(
            Task.kind == "lc_problem", Task.ref == slug, Task.status == "todo",
            Task.date >= week_start_of(today))):
        # A first solve planned for later is finished early; reviews ahead get a new date instead.
        early = outcome != "stuck" and not t.title.startswith(REVIEW_PREFIX)
        if t.date <= today or early:
            t.status, t.completed_at = "done", now
            session.add(t)
    session.flush()


def place_review(session: Session, slug: str, today: date, now: datetime,
                 keep: int | None = None) -> None:
    """Moves the problem's open review to the day it is due, in whichever planned week that is.

    A week without a plan needs nothing: the planner picks up what is due when it makes one.
    `keep` is a task to leave where it is.
    """
    for t in session.exec(select(Task).where(
            Task.kind == "lc_problem", Task.ref == slug, Task.status == "todo",
            Task.date >= today, col(Task.plan_id).is_not(None),
            col(Task.title).startswith(REVIEW_PREFIX))):
        if t.id != keep:
            session.delete(t)
    session.flush()
    due = review_dates(session, slug).get(slug)
    problem = session.get(Problem, slug)
    if due is None or problem is None:
        return
    still_planned = session.exec(select(Task.id).where(
        Task.kind == "lc_problem", Task.ref == slug, Task.status == "todo",
        Task.date >= week_start_of(today))).first()
    if still_planned is not None:
        return
    due = max(due, today)
    monday = week_start_of(due)
    dates = study_dates(monday, get_settings(session).study_days, due)
    if not dates:  # no study day left that week
        monday += timedelta(days=7)
        dates = study_dates(monday, get_settings(session).study_days, monday)
    plan = session.exec(select(Plan).where(Plan.week_start == monday)).first()
    if plan is None or not dates:
        return
    near = [d for d in dates if d <= max(due, dates[0]) + timedelta(days=SLACK)]
    load, order = dict.fromkeys(near, 0), dict.fromkeys(near, 0)
    for t in session.exec(select(Task).where(col(Task.date).in_(near), Task.status != "skipped")):
        load[t.date] += t.est_minutes
        order[t.date] = max(order[t.date], t.sort_order + 1)
    day = min(near, key=lambda d: (load[d], d))
    session.add(Task(plan_id=plan.id, date=day, title=f"{REVIEW_PREFIX}{problem.title} ({problem.difficulty})",
                     kind="lc_problem", ref=slug, track="coding", sort_order=order[day],
                     est_minutes=REVIEW_MINUTES.get(problem.difficulty, 25), created_at=now))


def catch_up(session: Session, today: date, now: datetime) -> None:
    """Brings back reviews due by this week that are on no list, because they were skipped or missed."""
    week_end = week_start_of(today) + timedelta(days=6)
    listed = set(session.exec(select(Task.ref).where(
        Task.kind == "lc_problem", Task.status == "todo", Task.date >= week_start_of(today))))
    waiting = sorted((due, slug) for slug, due in review_dates(session).items()
                     if due <= week_end and slug not in listed)
    for _, slug in waiting[:CATCH_UP]:
        place_review(session, slug, today, now)


def attempt_view(a: Attempt) -> dict:
    return a.model_dump(exclude={"slug", "created_at"})


def problem_view(p: Problem | None, slug: str, content: Content) -> dict:
    topic = next((t for t in content.topics_for("coding") if slug in t.problems), None)
    if topic is None and p is not None:
        topic = next((t for t in content.topics_for("coding")
                      if not set(t.lc_tags).isdisjoint(p.tags)), None)
    return {"slug": slug, "title": p.title if p else slug,
            "difficulty": p.difficulty if p else None,
            "topic": topic.name if topic else None,
            "url": f"https://leetcode.com/problems/{slug}/"}


def journal_payload(session: Session, content: Content, today: date) -> dict:
    written = attempts_by_slug(session)
    due = review_dates(session)
    done = practice_days(session, get_settings(session).timezone)
    bare = sorted((s for s in done if s not in written), key=lambda s: (-max(done[s]).toordinal(), s))
    bare = bare[:UNWRITTEN]
    problems = {p.slug: p for p in session.exec(
        select(Problem).where(col(Problem.slug).in_([*written, *bare])))}
    return {
        "today": today,
        "problems": [{**problem_view(problems.get(s), s, content), "next_review": due[s],
                      "attempts": [attempt_view(a) for a in reversed(attempts)]}
                     for s, attempts in sorted(written.items(), key=lambda x: (due[x[0]], x[0]))],
        "unwritten": [{**problem_view(problems.get(s), s, content), "solved": max(done[s])}
                      for s in bare],
    }
