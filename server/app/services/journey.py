"""The journey: one stretch per week since the first plan, and what happened in each."""
from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlmodel import Session, select

from ..content import Content, Topic
from ..models import (
    ActivityDay,
    Attempt,
    Plan,
    Problem,
    ResourceDone,
    Solve,
    Task,
    TopicProgress,
    TopicStat,
)
from ..planner.coding import RECALL_PREFIX, REVIEW_PREFIX
from ..planner.focus import solved_in_topic, topic_done
from ..planner.types import Snapshot
from ..store import get_settings
from ..timeutil import local_date, week_start_of
from .snapshot import build_snapshot

WEEK = timedelta(days=7)


def _week(session: Session, start: date) -> list[Task]:
    return list(session.exec(select(Task).where(Task.date >= start, Task.date < start + WEEK)))


def _minutes(tasks: list[Task]) -> tuple[int, int]:
    """(done, planned), skipped tasks left out."""
    return (sum(t.est_minutes for t in tasks if t.status == "done"),
            sum(t.est_minutes for t in tasks if t.status != "skipped"))


def _first_solves(session: Session, tz: str) -> dict[str, date]:
    """When each problem was first solved: from LeetCode, or a finished task it hasn't reported.

    Imported lists are left out, since they carry the import date.
    """
    solves = list(session.exec(select(Solve)))
    first = {s.slug: local_date(s.first_solved_at, tz) for s in solves if s.source == "sync"}
    imported = {s.slug for s in solves} - first.keys()
    # A task finished by writing "got stuck" isn't a solve. Getting it later is, even as a review.
    stuck: dict[str, set[date]] = defaultdict(set)
    solved: dict[str, set[date]] = defaultdict(set)
    began_stuck: dict[str, date] = {}
    for a in session.exec(select(Attempt).order_by(Attempt.date, Attempt.id)):
        (stuck if a.outcome == "stuck" else solved)[a.slug] |= {a.date, local_date(a.created_at, tz)}
        if a.outcome == "stuck" and a.slug not in solved:
            began_stuck.setdefault(a.slug, a.date)
        elif a.slug in began_stuck and a.slug not in imported:
            first[a.slug] = min(first.get(a.slug, a.date), a.date)
    for t in session.exec(select(Task).where(Task.kind == "lc_problem", Task.status == "done",
                                             Task.completed_at.is_not(None))):
        if not t.ref or t.ref in imported or t.title.startswith(RECALL_PREFIX):
            continue
        day = local_date(t.completed_at, tz)
        if day in stuck[t.ref] - solved[t.ref]:
            continue
        if t.title.startswith(REVIEW_PREFIX) and day <= began_stuck.get(t.ref, date.max):
            continue
        first[t.ref] = min(first.get(t.ref, day), day)
    return first


def _nth(days: list[date], n: int) -> list[date]:
    return [sorted(days)[n - 1]] if 0 < n <= len(days) else []


def finished_topics(session: Session, content: Content, snap: Snapshot, tz: str) -> dict[str, date]:
    """Finished topics and the day each was finished, as early as the records show."""
    marked = {p.topic_id: local_date(p.updated_at, tz) for p in session.exec(
        select(TopicProgress).where(TopicProgress.status == "done"))}
    read = {r.resource_id: local_date(r.done_at, tz) for r in session.exec(select(ResourceDone))}
    stats: dict[str, list[TopicStat]] = defaultdict(list)
    for row in session.exec(select(TopicStat).order_by(TopicStat.date)):
        stats[row.tag_slug].append(row)
    out = {}
    for t in content.topics.values():
        if not topic_done(snap, t):
            continue
        days = [marked[t.id]] if t.id in marked else []
        if t.track == "coding":
            days += [r.date for tag in t.lc_tags for r in stats[tag] if r.solved >= t.target_solved]
            days += _nth([local_date(s.first_solved_at, tz) for s in snap.solves.values()
                          if _counts_for(snap, t, s.slug)], t.target_solved)
        else:
            needed = [r.id for r in t.resources if not r.repeat]
            if needed and all(r in read for r in needed):
                days.append(max(read[r] for r in needed))
        out[t.id] = min(days, default=snap.today)
    return out


def _counts_for(snap: Snapshot, topic: Topic, slug: str) -> bool:
    problem = snap.problems.get(slug)
    return slug in topic.problems or (problem is not None
                                      and not set(topic.lc_tags).isdisjoint(problem.tags))


def _topic_view(topic: Topic) -> dict:
    return {"id": topic.id, "name": topic.name, "track": topic.track}


def journey_payload(session: Session, content: Content, today: date) -> dict:
    settings = get_settings(session)
    this_week = week_start_of(today)
    first_plan = session.exec(select(Plan.week_start).order_by(Plan.week_start)).first()
    start = min(first_plan or this_week, this_week)

    solved: dict[date, int] = defaultdict(int)
    for day in _first_solves(session, settings.timezone).values():
        solved[week_start_of(day)] += 1
    # Topics finished before the journey began are waiting at its start.
    topics: dict[date, list[dict]] = defaultdict(list)
    snap = build_snapshot(session, content, today)
    done = finished_topics(session, content, snap, settings.timezone)
    for topic_id, day in sorted(done.items(), key=lambda x: x[1]):
        topics[max(start, min(week_start_of(day), this_week))].append(
            _topic_view(content.topics[topic_id]))

    tasks: dict[date, list[Task]] = defaultdict(list)
    for t in session.exec(select(Task).where(Task.date >= start, Task.date < this_week + WEEK)):
        tasks[week_start_of(t.date)].append(t)
    weeks = []
    ws = start
    while ws <= this_week:
        done_min, planned = _minutes(tasks[ws])
        weeks.append({"week_start": ws, "done": done_min, "planned": planned,
                      "tasks_done": sum(t.status == "done" for t in tasks[ws]),
                      "problems": solved[ws], "topics": topics[ws]})
        ws += WEEK
    return {"weeks": weeks, "contest_date": settings.contest_date}


def _grew_most(session: Session, content: Content, snap: Snapshot, new: set[str],
               start: date) -> dict | None:
    """The coding topic that gained the most problems this week."""
    end = start + WEEK

    def solved_at(before: date) -> dict[str, int] | None:
        day = session.exec(select(TopicStat.date).where(TopicStat.date < before)
                           .order_by(TopicStat.date.desc())).first()
        if day is None:
            return None
        return {r.tag_slug: r.solved
                for r in session.exec(select(TopicStat).where(TopicStat.date == day))}

    before, after = solved_at(start), solved_at(end)
    best = None
    for t in content.topics_for("coding"):
        gain = sum(_counts_for(snap, t, slug) for slug in new)
        reached = max((after.get(x, 0) for x in t.lc_tags), default=0) if after else 0
        if before is not None and after is not None:
            gain = max(gain, reached - max((before.get(x, 0) for x in t.lc_tags), default=0))
        if gain <= 0 or (best is not None and gain <= best["gain"]):
            continue
        # LeetCode's count can trail tasks ticked off here; a past week can't use today's count.
        to = max(reached, gain) if after else max(solved_in_topic(snap, t), gain)
        best = {**_topic_view(t), "gain": gain, "solved": to, "target": t.target_solved}
    return best


def recap_payload(session: Session, content: Content, start: date, today: date) -> dict:
    settings = get_settings(session)
    tz = settings.timezone
    end = start + WEEK
    tasks = _week(session, start)
    done_min, planned = _minutes(tasks)
    snap = build_snapshot(session, content, today)
    new = {slug for slug, day in _first_solves(session, tz).items() if start <= day < end}
    active = {a.date for a in session.exec(select(ActivityDay).where(
        ActivityDay.date >= start, ActivityDay.date < end, ActivityDay.submissions > 0))}
    completed = [local_date(at, tz) for at in session.exec(select(Task.completed_at).where(
        Task.status == "done", Task.completed_at.is_not(None),
        Task.completed_at >= datetime.combine(start, datetime.min.time()) - timedelta(days=1),
        Task.completed_at < datetime.combine(end, datetime.min.time()) + timedelta(days=1)))]
    active |= {d for d in completed if start <= d < end}

    problems = {p.slug: p for p in session.exec(select(Problem).where(Problem.slug.in_(new)))}
    coming = _week(session, end)
    plan = session.exec(select(Plan).where(Plan.week_start == end)).first()
    focus = [content.topics[f["topic_id"]] for f in (plan.focus if plan else [])
             if f["topic_id"] in content.topics]
    done_topics = finished_topics(session, content, snap, tz)
    return {
        "week_start": start,
        "over": end <= today,
        "tasks_done": sum(t.status == "done" for t in tasks),
        "tasks_planned": sum(t.status != "skipped" for t in tasks),
        "done": done_min, "planned": planned,
        "active_days": len(active),
        "problems": [{"slug": s, "title": problems[s].title if s in problems else s,
                      "difficulty": problems[s].difficulty if s in problems else None,
                      "url": f"https://leetcode.com/problems/{s}/"} for s in sorted(new)],
        "grew": _grew_most(session, content, snap, new, start),
        "finished": [_topic_view(content.topics[i]) for i, d in done_topics.items()
                     if start <= d < end],
        "next": {"week_start": end, "ready": plan is not None,
                 "past": end < week_start_of(today), "minutes": _minutes(coming)[1],
                 "focus": [_topic_view(t) for t in focus]},
    }
