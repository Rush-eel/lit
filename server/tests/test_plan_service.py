from datetime import date, datetime, timedelta

from sqlmodel import select

from app.content import get_content, split_ref
from app.models import Plan, Problem, Task, TopicStat
from app.services.plans import get_or_create_plan, regenerate_plan, week_tasks
from app.services.snapshot import build_snapshot
from tests.factories import MON, WED, seed_problems, seed_settings

NOW = datetime(2026, 12, 23, 15, 0)


def make(session, week=MON, today=WED):
    return get_or_create_plan(session, get_content(), week, today, NOW)


def test_creates_plan_once(session):
    seed_settings(session)
    seed_problems(session)
    plan = make(session)
    tasks = week_tasks(session, MON)
    assert tasks and all(t.date >= WED for t in tasks)
    assert all(t.created_at == NOW for t in tasks)
    assert make(session).id == plan.id
    assert len(week_tasks(session, MON)) == len(tasks)
    focus = {(f["track"], f["topic_id"]) for f in plan.focus}
    assert {("coding", "cp-arrays-hashing"), ("probability", "prob-counting"),
            ("brainteasers", "bt-green-book")} <= focus
    assert "two-sum" in {t.ref for t in tasks}


def test_past_week_not_generated(session):
    seed_settings(session)
    assert make(session, week=date(2026, 12, 14)) is None


def test_carry_over_three_most_recent(session):
    seed_settings(session)
    prev = Plan(week_start=date(2026, 12, 14), phase="phase1", hours_budget=6, focus=[])
    session.add(prev)
    session.commit()
    for day in range(14, 19):
        session.add(Task(plan_id=prev.id, date=date(2026, 12, day), title=f"t{day}",
                         kind="reading", ref=f"carry-{day}", track="probability", est_minutes=30))
    session.add(Task(plan_id=prev.id, date=date(2026, 12, 15), title="done", kind="reading",
                     ref="done-one", track="probability", est_minutes=30, status="done"))
    session.commit()
    plan = make(session)
    moved = [t for t in week_tasks(session, MON) if (t.ref or "").startswith("carry-")]
    assert sorted(t.ref for t in moved) == ["carry-16", "carry-17", "carry-18"]
    assert all(t.date == WED and t.plan_id == plan.id for t in moved)
    old = {t.ref: t.status for t in session.exec(select(Task).where(Task.plan_id == prev.id))}
    assert old == {"carry-14": "skipped", "carry-15": "skipped", "done-one": "done"}


def test_regenerate_keeps_done_and_custom(session):
    seed_settings(session)
    seed_problems(session)
    plan = make(session)
    first = next(t for t in week_tasks(session, MON) if t.kind == "lc_problem")
    first.status = "done"
    session.add(first)
    session.add(Task(date=date(2026, 12, 24), title="Mock interview", kind="custom",
                     est_minutes=60))
    session.commit()
    regenerate_plan(session, get_content(), MON, WED, NOW)
    tasks = week_tasks(session, MON)
    assert [t.ref for t in tasks].count(first.ref) == 1
    assert any(t.title == "Mock interview" for t in tasks)
    assert any(t.status == "todo" and t.plan_id == plan.id for t in tasks)


def test_snapshot_uses_latest_topic_stats(session):
    seed_settings(session)
    session.add(TopicStat(date=date(2026, 12, 20), tag_slug="array", solved=3))
    session.add(TopicStat(date=date(2026, 12, 22), tag_slug="array", solved=5))
    session.commit()
    snap = build_snapshot(session, get_content(), WED)
    assert snap.tag_solved == {"array": 5}
    assert snap.settings.study_days == (1, 2, 3, 4, 5, 6, 7)


def test_concurrent_creation_returns_the_winner(session, engine, monkeypatch):
    from sqlmodel import Session

    from app.services import plans

    seed_settings(session)
    real = plans.generate_plan

    def racing(*args, **kwargs):
        monkeypatch.setattr(plans, "generate_plan", real)
        session.rollback()  # the shared in-memory connection allows one writer at a time
        with Session(engine) as other:
            get_or_create_plan(other, get_content(), MON, WED, NOW)
        session.add(Plan(week_start=MON, phase="phase1", hours_budget=6, focus=[]))
        session.flush()

    monkeypatch.setattr(plans, "generate_plan", racing)
    plan = make(session)
    assert plan is not None and week_tasks(session, MON)
    assert len(session.exec(select(Plan)).all()) == 1


NEXT = date(2026, 12, 28)


def _todo(session, plan):
    return session.exec(select(Task).where(Task.plan_id == plan.id, Task.status == "todo")).all()


def test_planning_ahead_leaves_this_week_alone(session):
    seed_settings(session)
    seed_problems(session)
    this = make(session)
    before = {(t.id, t.date) for t in _todo(session, this)}
    ahead = make(session, week=NEXT)
    assert before and {(t.id, t.date) for t in _todo(session, this)} == before
    planned = {t.ref for t in _todo(session, this)} - {"timed-set"}
    assert not planned & {t.ref for t in _todo(session, ahead)}  # nothing planned twice


def _once_only(session, plan):
    """The plan's open refs, minus work that is meant to come back every week."""
    refs = {t.ref for t in _todo(session, plan) if t.ref} - {"timed-set"}
    return {r for r in refs if not (
        (res := get_content().resource(split_ref(r)[0])) and res.repeat)}


def test_no_week_ahead_repeats_another(session):
    seed_settings(session)
    for i in range(80):
        session.add(Problem(slug=f"p{i}", title=f"P{i}", difficulty="Easy",
                            tags=["array", "hash-table"], ac_rate=50.0))
    session.commit()
    plans = [make(session, week=MON + timedelta(days=7 * i)) for i in range(5)]
    seen: set[str] = set()
    for plan in plans:
        refs = _once_only(session, plan)
        assert refs and not refs & seen
        seen |= refs

    # Rebuilding this week must not take what later weeks already hold.
    regenerate_plan(session, get_content(), MON, WED, NOW)
    later = set().union(*(_once_only(session, p) for p in plans[1:]))
    this = _once_only(session, plans[0])
    assert this and not this & later


def test_plan_made_ahead_carries_over_once_when_its_week_starts(session):
    seed_settings(session)
    seed_problems(session)
    this = make(session)
    ahead = make(session, week=NEXT)
    later = datetime(2026, 12, 29, 15, 0)

    def read():
        return get_or_create_plan(session, get_content(), NEXT, date(2026, 12, 29), later)

    old = {t.id for t in _todo(session, this)}
    assert read().id == ahead.id
    moved = [t for t in week_tasks(session, NEXT) if t.id in old]
    assert 1 <= len(moved) <= 3 and all(t.date == date(2026, 12, 29) for t in moved)
    assert _todo(session, this) == []
    refs = [t.ref for t in _todo(session, ahead) if t.ref]
    assert len(refs) == len(set(refs))

    # Un-checking an old task later must not pull it into this week.
    old_task = session.exec(select(Task).where(Task.plan_id == this.id)).first() or moved[0]
    old_task.plan_id, old_task.date, old_task.status = this.id, date(2026, 12, 24), "todo"
    session.add(old_task)
    session.commit()
    read()
    assert old_task.date == date(2026, 12, 24)
