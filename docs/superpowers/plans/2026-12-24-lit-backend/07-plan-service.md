# Task 13: Snapshot, Plan Service, Plan Routes

**Files:**
- Modify: `server/app/timeutil.py` (add `local_date`)
- Create: `server/app/services/__init__.py` (empty), `server/app/services/snapshot.py`, `server/app/services/views.py`, `server/app/services/plans.py`, `server/app/routes/plans.py`
- Create: `server/tests/factories.py`
- Modify: `server/app/main.py` (include plans router)
- Test: `server/tests/test_plan_service.py`, `server/tests/test_plan_routes.py`

**Interfaces:**
- Consumes: `get_settings` (Task 6), `generate_plan`, `next_picks`, `phase_for`, `PRACTICE_REF`, planner types (Task 12), `study_dates` (Task 12), `get_content_dep`, `get_now`, `require_auth` (Task 7).
- Produces:
  - `app.timeutil.local_date(now: datetime, tz: str) -> date`
  - `app.services.snapshot`: `planner_settings(AppSettings) -> PlannerSettings`, `latest_tag_solved(session) -> dict[str,int]`, `build_snapshot(session, content, today) -> Snapshot`
  - `app.services.views`: `task_url(task, content) -> str | None`, `task_view(task, content) -> dict` with keys `id, plan_id, date, title, kind, ref, track, est_minutes, status, completed_at, sort_order, url`
  - `app.services.plans`: `CARRY_OVER_LIMIT = 3`, `week_tasks(session, week_start) -> list[Task]`, `plan_payload(session, content, plan) -> dict` (keys `id, week_start, phase, hours_budget, focus, generated_at, tasks`), `get_or_create_plan(session, content, week_start, today, now) -> Plan | None`, `regenerate_plan(session, content, week_start, today, now) -> Plan`
  - Routes: `GET /api/plans/{week_start}` (422 if not Monday, 404 for a past week with no plan), `POST /api/plans/{week_start}/regenerate` (422 for a past week), `GET /api/next` → `{"picks": [{slug, title, difficulty, topic_id, reason, url}]}`
  - Test helpers `tests.factories`: `WED = date(2026, 12, 23)`, `MON = date(2026, 12, 21)`, `seed_settings(session, **overrides) -> AppSettings`, `seed_problems(session) -> None`

- [ ] **Step 1: Write factories and failing tests**

`server/tests/factories.py`:
```python
from datetime import date

from app.models import AppSettings, Problem

MON = date(2026, 12, 21)
WED = date(2026, 12, 23)


def seed_settings(session, **overrides) -> AppSettings:
    s = session.get(AppSettings, 1) or AppSettings(id=1)
    for k, v in {"leetcode_username": "me", "weekly_hours": 6.0, **overrides}.items():
        setattr(s, k, v)
    session.add(s)
    session.commit()
    return s


def seed_problems(session) -> None:
    rows = [
        ("contains-duplicate", "Contains Duplicate", "Easy", ["array", "hash-table"], 63.0),
        ("valid-anagram", "Valid Anagram", "Easy", ["hash-table", "string"], 66.0),
        ("two-sum", "Two Sum", "Easy", ["array", "hash-table"], 55.0),
        ("group-anagrams", "Group Anagrams", "Medium", ["array", "hash-table"], 70.0),
        ("top-k-frequent-elements", "Top K Frequent Elements", "Medium",
         ["array", "hash-table"], 64.0),
    ]
    for slug, title, diff, tags, ac in rows:
        session.add(Problem(slug=slug, title=title, difficulty=diff, tags=tags, ac_rate=ac))
    session.commit()
```

`server/tests/test_plan_service.py`:
```python
from datetime import date, datetime

from sqlmodel import select

from app.content import get_content
from app.models import Plan, Task, TopicStat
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
```

`server/tests/test_plan_routes.py`:
```python
from tests.factories import seed_problems, seed_settings


def test_get_plan_generates(auth_client, session):
    seed_settings(session)
    seed_problems(session)
    body = auth_client.get("/api/plans/2026-12-21").json()
    assert body["week_start"] == "2026-12-21" and body["focus"]
    assert body["tasks"] and all(t["date"] >= "2026-12-23" for t in body["tasks"])
    lc = next(t for t in body["tasks"] if t["kind"] == "lc_problem")
    assert lc["url"] == f"https://leetcode.com/problems/{lc['ref']}/"


def test_plan_week_validation(auth_client, session):
    seed_settings(session)
    assert auth_client.get("/api/plans/2026-12-22").status_code == 422
    assert auth_client.get("/api/plans/2026-12-14").status_code == 404
    assert auth_client.post("/api/plans/2026-12-14/regenerate").status_code == 422


def test_regenerate_route(auth_client, session):
    seed_settings(session)
    seed_problems(session)
    first = auth_client.get("/api/plans/2026-12-21").json()
    again = auth_client.post("/api/plans/2026-12-21/regenerate").json()
    assert again["id"] == first["id"] and again["tasks"]


def test_next_picks(auth_client, session):
    seed_settings(session)
    seed_problems(session)
    picks = auth_client.get("/api/next").json()["picks"]
    assert len(picks) == 3
    assert picks[0]["topic_id"] == "cp-arrays-hashing"
    assert picks[0]["url"].startswith("https://leetcode.com/problems/")


def test_plans_require_auth(client):
    assert client.get("/api/plans/2026-12-21").status_code == 401
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_plan_service.py tests/test_plan_routes.py`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.services'`.

- [ ] **Step 3: Add `local_date`**

Append to `server/app/timeutil.py`:
```python
def local_date(now: datetime, tz: str) -> date:
    """Calendar date in `tz` for a naive-UTC `now`."""
    return now.replace(tzinfo=UTC).astimezone(ZoneInfo(tz)).date()
```

- [ ] **Step 4: Implement snapshot and views**

`server/app/services/snapshot.py`:
```python
from datetime import date

from sqlalchemy import func
from sqlmodel import Session, select

from ..content import Content
from ..models import AppSettings, Problem, ResourceDone, Solve, TopicProgress, TopicStat
from ..planner import PlannerSettings, ProblemInfo, Snapshot, SolveInfo
from ..store import get_settings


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
    solves = {
        s.slug: SolveInfo(slug=s.slug, first_solved_at=s.first_solved_at,
                          last_solved_at=s.last_solved_at)
        for s in session.exec(select(Solve))
    }
    return Snapshot(
        settings=planner_settings(get_settings(session)), content=content, problems=problems,
        solves=solves, tag_solved=latest_tag_solved(session),
        topic_status={tp.topic_id: tp.status for tp in session.exec(select(TopicProgress))},
        resources_done=frozenset(r.resource_id for r in session.exec(select(ResourceDone))),
        today=today,
    )
```

`server/app/services/views.py`:
```python
from ..content import Content
from ..models import Task
from ..planner import PRACTICE_REF


def task_url(task: Task, content: Content) -> str | None:
    if task.kind == "lc_problem" and task.ref:
        return f"https://leetcode.com/problems/{task.ref}/"
    if task.ref == PRACTICE_REF:
        return "https://leetcode.com/contest/"
    if task.ref and (resource := content.resource(task.ref)):
        return resource.url
    return None


def task_view(task: Task, content: Content) -> dict:
    return {
        "id": task.id, "plan_id": task.plan_id, "date": task.date, "title": task.title,
        "kind": task.kind, "ref": task.ref, "track": task.track,
        "est_minutes": task.est_minutes, "status": task.status,
        "completed_at": task.completed_at, "sort_order": task.sort_order,
        "url": task_url(task, content),
    }
```

- [ ] **Step 5: Implement plan service**

`server/app/services/plans.py`:
```python
from datetime import date, datetime, timedelta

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


def get_or_create_plan(session: Session, content: Content, week_start: date, today: date,
                       now: datetime) -> Plan | None:
    plan = _find(session, week_start)
    if plan is not None:
        return plan
    if week_start < week_start_of(today):
        return None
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
```

- [ ] **Step 6: Implement routes**

`server/app/routes/plans.py`:
```python
from dataclasses import asdict
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..planner import next_picks
from ..services.plans import get_or_create_plan, plan_payload, regenerate_plan
from ..services.snapshot import build_snapshot
from ..store import get_settings
from ..timeutil import local_date, week_start_of

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


def _today(session: Session, now) -> date:
    return local_date(now, get_settings(session).timezone)


def _require_monday(week_start: date) -> None:
    if week_start.weekday() != 0:
        raise HTTPException(status_code=422, detail="week_start must be a Monday")


@router.get("/plans/{week_start}")
def read_plan(week_start: date, session: Session = Depends(get_session),
              content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    _require_monday(week_start)
    plan = get_or_create_plan(session, content, week_start, _today(session, now), now)
    if plan is None:
        raise HTTPException(status_code=404, detail="No plan for this past week")
    return plan_payload(session, content, plan)


@router.post("/plans/{week_start}/regenerate")
def regenerate(week_start: date, session: Session = Depends(get_session),
               content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    _require_monday(week_start)
    today = _today(session, now)
    if week_start < week_start_of(today):
        raise HTTPException(status_code=422, detail="Cannot regenerate a past week")
    return plan_payload(session, content, regenerate_plan(session, content, week_start, today, now))


@router.get("/next")
def next_problems(session: Session = Depends(get_session), content=Depends(get_content_dep),
                  now=Depends(get_now)) -> dict:
    snap = build_snapshot(session, content, _today(session, now))
    return {"picks": [asdict(p) | {"url": f"https://leetcode.com/problems/{p.slug}/"}
                      for p in next_picks(snap)]}
```

Include in `server/app/main.py`: `from .routes import plans as plans_routes` and `app.include_router(plans_routes.router)`.

- [ ] **Step 7: Run tests**

Run: `pytest -q && ruff check .`
Expected: all pass.

- [ ] **Step 8: Commit**

```bash
git add server/app server/tests
git commit -m "feat(server): persist weekly plans with carry-over and regeneration

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
