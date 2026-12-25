from collections import defaultdict
from datetime import date, timedelta

from sqlmodel import Session, select

from ..content import Content
from ..models import ActivityDay, Plan, Problem, Solve, SyncRun, Task, TopicProgress, TopicStat
from ..planner.focus import missing_prereqs, solved_in_topic, topic_done
from ..timeutil import week_start_of
from .snapshot import build_snapshot

DIFFS = ("Easy", "Medium", "Hard")


def _solved_totals(session: Session) -> dict[str, int]:
    last_ok = session.exec(select(SyncRun).where(SyncRun.status == "ok")
                           .order_by(SyncRun.id.desc())).first()
    if last_ok and last_ok.stats.get("solved"):
        totals = {"All": 0, **{d: 0 for d in DIFFS}}
        totals.update({k: int(v) for k, v in last_ok.stats["solved"].items()})
        return totals
    counts = {d: 0 for d in DIFFS}
    for _, diff in session.exec(select(Solve.slug, Problem.difficulty)
                                .join(Problem, Problem.slug == Solve.slug)):
        if diff in counts:
            counts[diff] += 1
    return {"All": sum(counts.values()), **counts}


def progress_payload(session: Session, content: Content, today: date) -> dict:
    snap = build_snapshot(session, content, today)
    coding = content.topics_for("coding")
    topics = [{"id": t.id, "name": t.name, "solved": solved_in_topic(snap, t),
               "target": t.target_solved, "importance": t.importance,
               "unlocked": not missing_prereqs(snap, t)} for t in coding]

    by_date: dict[date, dict[str, int]] = defaultdict(dict)
    for row in session.exec(select(TopicStat).where(TopicStat.date >= today - timedelta(days=120))):
        by_date[row.date][row.tag_slug] = row.solved
    series = [{"date": d, "topics": {t.id: max((tags.get(x, 0) for x in t.lc_tags), default=0)
                                     for t in coding}}
              for d, tags in sorted(by_date.items())]

    activity = [{"date": a.date, "submissions": a.submissions} for a in session.exec(
        select(ActivityDay).where(ActivityDay.date >= today - timedelta(days=365))
        .order_by(ActivityDay.date))]

    syllabus = []
    for track in content.tracks.values():
        if track.id == "coding":
            continue
        ids = [r.id for t in content.topics_for(track.id) for r in t.resources if not r.repeat]
        syllabus.append({"track": track.id, "name": track.name, "total": len(ids),
                         "done": sum(1 for i in ids if i in snap.resources_done)})

    weeks = []
    current = week_start_of(today)
    for i in range(7, -1, -1):
        ws = current - timedelta(weeks=i)
        tasks = session.exec(select(Task).where(Task.date >= ws,
                                                Task.date <= ws + timedelta(days=6))).all()
        plan = session.exec(select(Plan).where(Plan.week_start == ws)).first()
        weeks.append({
            "week_start": ws,
            "planned": sum(t.est_minutes for t in tasks if t.status != "skipped"),
            "done": sum(t.est_minutes for t in tasks if t.status == "done"),
            "budget": plan.hours_budget * 60 if plan else None,
        })

    return {"solved": _solved_totals(session), "topics": topics, "solved_over_time": series,
            "activity": activity, "syllabus": syllabus, "weekly_minutes": weeks}


def roadmap_payload(session: Session, content: Content, today: date) -> dict:
    snap = build_snapshot(session, content, today)
    rows = {tp.topic_id: tp for tp in session.exec(select(TopicProgress))}
    tracks = []
    for track in content.tracks.values():
        items = []
        for t in content.topics_for(track.id):
            tp = rows.get(t.id)
            missing = missing_prereqs(snap, t)
            done = topic_done(snap, t)
            item = {
                "id": t.id, "name": t.name, "order": t.order, "est_hours": t.est_hours,
                "status": tp.status if tp else ("done" if done else "not_started"),
                "confidence": tp.confidence if tp else None, "done": done,
                "locked": bool(missing),
                "missing_prereqs": [content.topics[m].name for m in missing],
                "resources": [{"id": r.id, "type": r.type, "title": r.title, "ref": r.ref,
                               "url": r.url, "est_minutes": r.est_minutes, "repeat": r.repeat,
                               "done": r.id in snap.resources_done} for r in t.resources],
            }
            if t.track == "coding":
                item |= {"solved": solved_in_topic(snap, t), "target": t.target_solved,
                         "importance": t.importance, "problems": list(t.problems)}
            items.append(item)
        tracks.append({"id": track.id, "name": track.name, "color": track.color, "topics": items})
    return {"tracks": tracks}
