import logging
import re
from datetime import date, datetime, timedelta

from sqlalchemy import func
from sqlmodel import Session, select

from .leetcode import CatalogProblem, LeetCodeError, Profile
from .models import ActivityDay, Problem, Solve, SyncRun, Task, TopicStat
from .planner.coding import REVIEW_PREFIX
from .services.journal import place_review
from .store import get_settings
from .timeutil import local_date

log = logging.getLogger(__name__)

CATALOG_MAX_AGE = timedelta(days=7)
_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_URL_RE = re.compile(r"leetcode\.com/problems/([a-z0-9-]+)")


def _upsert_problem(session: Session, p: CatalogProblem, now: datetime,
                    known: dict[str, Problem] | None = None) -> bool:
    """Returns True if a new row was inserted. `known` (all rows) saves a query per problem."""
    row = session.get(Problem, p.slug) if known is None else known.get(p.slug)
    created = row is None
    if created:
        row = Problem(slug=p.slug, title=p.title, difficulty=p.difficulty)
    row.frontend_id, row.title, row.difficulty = p.frontend_id, p.title, p.difficulty
    row.tags, row.paid_only, row.ac_rate, row.updated_at = list(p.tags), p.paid_only, p.ac_rate, now
    session.add(row)
    return created


def catalog_is_stale(session: Session, now: datetime) -> bool:
    newest = session.exec(select(func.max(Problem.updated_at))).one()
    return newest is None or newest < now - CATALOG_MAX_AGE


def refresh_catalog(session: Session, client, now: datetime) -> int:
    problems = client.get_catalog()
    known = {p.slug: p for p in session.exec(select(Problem))}
    for p in problems:
        _upsert_problem(session, p, now, known)
    return len(problems)


def _upsert_solve(session: Session, slug: str, ts: datetime, source: str) -> bool:
    row = session.get(Solve, slug)
    if row is None:
        session.add(Solve(slug=slug, first_solved_at=ts, last_solved_at=ts, source=source))
        return True
    row.first_solved_at = min(row.first_solved_at, ts)
    row.last_solved_at = max(row.last_solved_at, ts)
    session.add(row)
    return False


def _apply_profile(session: Session, profile: Profile, today: date, tz: str, now: datetime) -> tuple[int, int]:
    latest: dict[str, datetime] = {}
    added = 0
    for ac in profile.recent:
        added += _upsert_solve(session, ac.slug, ac.timestamp, "sync")
        latest[ac.slug] = max(latest.get(ac.slug, ac.timestamp), ac.timestamp)
    session.flush()

    stats = {s.tag_slug: s for s in session.exec(select(TopicStat).where(TopicStat.date == today))}
    for tag, solved in profile.tag_solved.items():
        stat = stats.get(tag) or TopicStat(date=today, tag_slug=tag, solved=solved)
        stat.solved = solved
        session.add(stat)

    days = {a.date: a for a in session.exec(select(ActivityDay))}
    for day, count in profile.calendar.items():
        row = days.get(day) or ActivityDay(date=day, submissions=count)
        row.submissions = count
        session.add(row)

    completed = 0
    if latest:
        tasks = session.exec(
            select(Task).where(Task.kind == "lc_problem", Task.status == "todo",
                               Task.ref.in_(list(latest)))
        ).all()
        for task in tasks:
            ts = latest[task.ref]
            # A solve from the day a later review was set isn't that review, even once its day comes.
            solved_on = local_date(ts, tz)
            if (task.title.startswith(REVIEW_PREFIX)
                    and solved_on < task.date and solved_on <= local_date(task.created_at, tz)):
                continue
            if ts >= task.created_at:
                task.status, task.completed_at = "done", ts
                session.add(task)
                completed += 1
        session.flush()
        for slug in {t.ref for t in tasks if t.status == "done"}:
            place_review(session, slug, today, now)
    return added, completed


def _ensure_problems(session: Session, client, slugs: list[str], now: datetime) -> int:
    added = 0
    for slug in slugs:
        if session.get(Problem, slug) is not None:
            continue
        found = client.get_question(slug)
        if found is not None:
            _upsert_problem(session, found, now)
        else:
            session.add(Problem(slug=slug, title=slug.replace("-", " ").title(), difficulty="Medium",
                                updated_at=now))
        added += 1
    return added


def run_sync(session: Session, client, now: datetime) -> SyncRun:
    settings = get_settings(session)
    run = SyncRun(started_at=now)
    session.add(run)
    session.commit()
    session.refresh(run)
    run_id = run.id
    try:
        if not settings.leetcode_username:
            raise LeetCodeError("LeetCode username is not set (Settings)")
        profile = client.get_profile(settings.leetcode_username)
        solves_added, completed = _apply_profile(
            session, profile, local_date(now, settings.timezone), settings.timezone, now)
        refreshed = catalog_is_stale(session, now)
        if refreshed:
            refresh_catalog(session, client, now)
        session.flush()
        problems_added = _ensure_problems(session, client, [a.slug for a in profile.recent], now)
        run = session.get(SyncRun, run_id)
        run.status = "ok"
        run.stats = {"solves_added": solves_added, "tasks_completed": completed,
                     "catalog_refreshed": refreshed, "problems_added": problems_added,
                     "solved": profile.solved}
    except LeetCodeError as exc:
        session.rollback()
        run = session.get(SyncRun, run_id)
        run.status, run.error = "error", str(exc)
    except Exception as exc:  # a sync must never stay "running" or take the app down
        log.exception("sync failed")
        session.rollback()
        run = session.get(SyncRun, run_id)
        run.status, run.error = "error", f"Unexpected error: {exc}"
    run.finished_at = now
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def parse_slug(line: str) -> str | None:
    text = line.strip().lower()
    if not text:
        return None
    if m := _URL_RE.search(text):
        return m.group(1)
    return text if _SLUG_RE.match(text) else None


def import_solves(session: Session, client, lines: list[str], now: datetime
                  ) -> tuple[list[str], list[str]]:
    imported: list[str] = []
    unknown: list[str] = []
    for line in lines:
        if not line.strip():
            continue
        slug = parse_slug(line)
        if slug is None:
            unknown.append(line.strip())
            continue
        if session.get(Problem, slug) is None:
            found = client.get_question(slug)
            if found is None:
                unknown.append(line.strip())
                continue
            _upsert_problem(session, found, now)
        _upsert_solve(session, slug, now, "manual")
        imported.append(slug)
    session.commit()
    return imported, unknown
