# Tasks 14–16: Remaining Routes, CI, README

### Task 14: Task CRUD + Today routes

**Files:**
- Create: `server/app/services/streak.py`, `server/app/routes/tasks.py`, `server/app/routes/today.py`
- Modify: `server/app/main.py` (include both routers)
- Test: `server/tests/test_task_routes.py`

**Interfaces:**
- Consumes: `task_view` (Task 13), `planner_settings` (Task 13), `phase_for`, `local_date`, `week_start_of`, `get_settings`.
- Produces:
  - `app.services.streak.compute_streak(session, today) -> int`: consecutive days ending today (or yesterday if today is not active yet) with LeetCode submissions > 0 or a task completed that day
  - `GET /api/tasks?from=YYYY-MM-DD&to=YYYY-MM-DD` → `[task_view]` (inclusive; 422 if `to < from`)
  - `POST /api/tasks {title, date, est_minutes=30, track=null}` → 201 `task_view` (kind `custom`, no plan)
  - `PATCH /api/tasks/{id} {status?, date?, title?, sort_order?, est_minutes?}` → `task_view`; 404 if missing
  - `DELETE /api/tasks/{id}` → 204
  - Marking a `reading`/`practice` task whose `ref` is a non-repeat resource **done** inserts `ResourceDone`. Un-marking deletes it unless another done task has the same `ref`.
  - `GET /api/today` → `{date, phase, days_until_contest, streak, tasks: [task_view], last_sync: SyncRun | null}`

- [ ] **Step 1: Write the failing tests**

`server/tests/test_task_routes.py`:
```python
from datetime import date, datetime

from app.models import ActivityDay, ResourceDone, SyncRun, Task
from tests.factories import seed_settings


def new_task(client, **kw):
    body = {"title": "Mock interview", "date": "2026-12-23", "est_minutes": 45, **kw}
    return client.post("/api/tasks", json=body)


def test_task_crud(auth_client):
    created = new_task(auth_client)
    assert created.status_code == 201
    t = created.json()
    assert t["kind"] == "custom" and t["plan_id"] is None and t["status"] == "todo"
    listed = auth_client.get("/api/tasks", params={"from": "2026-12-21", "to": "2026-12-27"}).json()
    assert [x["id"] for x in listed] == [t["id"]]
    patched = auth_client.patch(f"/api/tasks/{t['id']}", json={"title": "Mock #2",
                                                                "date": "2026-12-24"}).json()
    assert patched["title"] == "Mock #2" and patched["date"] == "2026-12-24"
    assert auth_client.delete(f"/api/tasks/{t['id']}").status_code == 204
    assert auth_client.get("/api/tasks", params={"from": "2026-12-21", "to": "2026-12-27"}).json() == []


def test_task_validation(auth_client):
    assert new_task(auth_client, track="cooking").status_code == 422
    assert new_task(auth_client, title="").status_code == 422
    assert auth_client.patch("/api/tasks/999", json={"title": "x"}).status_code == 404
    assert auth_client.get("/api/tasks", params={"from": "2026-12-27",
                                                 "to": "2026-12-21"}).status_code == 422


def add(session, **kw):
    t = Task(date=date(2026, 12, 23), title="t", est_minutes=30, **kw)
    session.add(t)
    session.commit()
    return t.id


def test_done_records_resource_and_undo_removes(auth_client, session):
    tid = add(session, kind="reading", ref="prob-counting-l1-3", track="probability", plan_id=None)
    done = auth_client.patch(f"/api/tasks/{tid}", json={"status": "done"}).json()
    assert done["completed_at"] is not None
    assert session.get(ResourceDone, "prob-counting-l1-3") is not None
    auth_client.patch(f"/api/tasks/{tid}", json={"status": "todo"})
    session.expire_all()
    assert session.get(ResourceDone, "prob-counting-l1-3") is None


def test_undo_keeps_resource_if_other_done_task(auth_client, session):
    a = add(session, kind="reading", ref="prob-counting-bh1", track="probability")
    b = add(session, kind="reading", ref="prob-counting-bh1", track="probability")
    auth_client.patch(f"/api/tasks/{a}", json={"status": "done"})
    auth_client.patch(f"/api/tasks/{b}", json={"status": "done"})
    auth_client.patch(f"/api/tasks/{a}", json={"status": "todo"})
    session.expire_all()
    assert session.get(ResourceDone, "prob-counting-bh1") is not None


def test_repeat_resource_not_recorded(auth_client, session):
    tid = add(session, kind="practice", ref="mm-zetamac", track="mental_math")
    auth_client.patch(f"/api/tasks/{tid}", json={"status": "done"})
    assert session.get(ResourceDone, "mm-zetamac") is None


def test_today(auth_client, session):
    seed_settings(session, contest_date=date(2027, 3, 1))
    session.add(ActivityDay(date=date(2026, 12, 22), submissions=3))
    session.add(Task(date=date(2026, 12, 23), title="today", kind="custom", est_minutes=20,
                     status="done", completed_at=datetime(2026, 12, 23, 9, 0)))
    session.add(Task(date=date(2026, 12, 24), title="tomorrow", kind="custom", est_minutes=20))
    session.add(SyncRun(status="ok", stats={}))
    session.commit()
    body = auth_client.get("/api/today").json()
    assert body["date"] == "2026-12-23" and body["phase"] == "phase1"
    assert body["days_until_contest"] == 68
    assert body["streak"] == 2
    assert [t["title"] for t in body["tasks"]] == ["today"]
    assert body["last_sync"]["status"] == "ok"
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_task_routes.py`
Expected: FAIL (404s, since the routes don't exist yet).

- [ ] **Step 3: Implement**

`server/app/services/streak.py`:
```python
from datetime import date, timedelta

from sqlmodel import Session, select

from ..models import ActivityDay, Task


def compute_streak(session: Session, today: date) -> int:
    active = {a.date for a in session.exec(select(ActivityDay).where(ActivityDay.submissions > 0))}
    active |= {t.completed_at.date() for t in session.exec(
        select(Task).where(Task.status == "done", Task.completed_at.is_not(None)))}
    day = today if today in active else today - timedelta(days=1)
    streak = 0
    while day in active:
        streak += 1
        day -= timedelta(days=1)
    return streak
```

`server/app/routes/tasks.py`:
```python
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, field_validator
from sqlmodel import Session, select

from ..auth import require_auth
from ..content import TRACK_IDS, Content
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..models import ResourceDone, Task
from ..services.views import task_view

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


def _check_track(v: str | None) -> str | None:
    if v is not None and v not in TRACK_IDS:
        raise ValueError(f"unknown track '{v}'")
    return v


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    date: date
    est_minutes: int = Field(default=30, gt=0, le=600)
    track: str | None = None

    @field_validator("track")
    @classmethod
    def _track(cls, v: str | None) -> str | None:
        return _check_track(v)


class TaskPatch(BaseModel):
    status: Literal["todo", "done", "skipped"] | None = None
    date: date | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    sort_order: int | None = None
    est_minutes: int | None = Field(default=None, gt=0, le=600)


def _set_status(session: Session, content: Content, task: Task, status: str, now) -> None:
    task.status = status
    task.completed_at = now if status == "done" else None
    resource = content.resource(task.ref) if task.ref and task.kind in ("reading", "practice") \
        else None
    if resource is None or resource.repeat:
        return
    row = session.get(ResourceDone, resource.id)
    if status == "done" and row is None:
        session.add(ResourceDone(resource_id=resource.id, done_at=now))
    elif status != "done" and row is not None:
        other = session.exec(select(Task).where(Task.ref == task.ref, Task.status == "done",
                                                Task.id != task.id)).first()
        if other is None:
            session.delete(row)


def _get(session: Session, task_id: int) -> Task:
    task = session.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


@router.get("/tasks")
def list_tasks(from_: date = Query(alias="from"), to: date = Query(),
               session: Session = Depends(get_session),
               content=Depends(get_content_dep)) -> list[dict]:
    if to < from_:
        raise HTTPException(status_code=422, detail="'to' must be on or after 'from'")
    rows = session.exec(select(Task).where(Task.date >= from_, Task.date <= to)
                        .order_by(Task.date, Task.sort_order, Task.id)).all()
    return [task_view(t, content) for t in rows]


@router.post("/tasks", status_code=201)
def create_task(body: TaskCreate, session: Session = Depends(get_session),
                content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    task = Task(date=body.date, title=body.title, kind="custom", track=body.track,
                est_minutes=body.est_minutes, created_at=now)
    session.add(task)
    session.commit()
    session.refresh(task)
    return task_view(task, content)


@router.patch("/tasks/{task_id}")
def update_task(task_id: int, body: TaskPatch, session: Session = Depends(get_session),
                content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    task = _get(session, task_id)
    if body.status is not None and body.status != task.status:
        _set_status(session, content, task, body.status, now)
    for field in ("date", "title", "sort_order", "est_minutes"):
        value = getattr(body, field)
        if value is not None:
            setattr(task, field, value)
    session.add(task)
    session.commit()
    session.refresh(task)
    return task_view(task, content)


@router.delete("/tasks/{task_id}", status_code=204)
def delete_task(task_id: int, session: Session = Depends(get_session)) -> Response:
    session.delete(_get(session, task_id))
    session.commit()
    return Response(status_code=204)
```

`server/app/routes/today.py`:
```python
from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from ..auth import require_auth
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..models import SyncRun, Task
from ..planner import phase_for
from ..services.snapshot import planner_settings
from ..services.streak import compute_streak
from ..services.views import task_view
from ..store import get_settings
from ..timeutil import local_date, week_start_of

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


@router.get("/today")
def today_view(session: Session = Depends(get_session), content=Depends(get_content_dep),
               now=Depends(get_now)) -> dict:
    s = get_settings(session)
    today = local_date(now, s.timezone)
    tasks = session.exec(select(Task).where(Task.date == today)
                         .order_by(Task.sort_order, Task.id)).all()
    days_until = (s.contest_date - today).days if s.contest_date and s.contest_date >= today \
        else None
    return {
        "date": today,
        "phase": phase_for(planner_settings(s), week_start_of(today)),
        "days_until_contest": days_until,
        "streak": compute_streak(session, today),
        "tasks": [task_view(t, content) for t in tasks],
        "last_sync": session.exec(select(SyncRun).order_by(SyncRun.id.desc())).first(),
    }
```

Include both routers in `server/app/main.py` (`from .routes import tasks as tasks_routes`, `from .routes import today as today_routes`, then `app.include_router(...)` for each).

- [ ] **Step 4: Run tests**

Run: `pytest -q && ruff check .`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add server/app server/tests
git commit -m "feat(server): add task CRUD and today routes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 15: Progress, roadmap, topic/resource progress, solve import

**Files:**
- Create: `server/app/services/progress.py`, `server/app/routes/progress.py`, `server/app/routes/solves.py`
- Modify: `server/app/main.py` (include both routers)
- Test: `server/tests/test_progress_routes.py`

**Interfaces:**
- Consumes: `build_snapshot`, `solved_in_topic`, `missing_prereqs`, `topic_done` (Task 10), `import_solves` (Task 6), `get_leetcode`.
- Produces:
  - `app.services.progress.progress_payload(session, content, today) -> dict` with keys:
    - `solved`: LeetCode totals from the latest ok sync (`stats["solved"]`), else counted from `solve` joined to `problem`; always has `All, Easy, Medium, Hard`
    - `topics`: `[{id, name, solved, target, importance, unlocked}]` for coding topics
    - `solved_over_time`: `[{date, topics: {topic_id: solved}}]` from `topic_stat`, last 120 days
    - `activity`: `[{date, submissions}]`, last 365 days
    - `syllabus`: `[{track, name, done, total}]` for non-coding tracks (non-repeat resources)
    - `weekly_minutes`: 8 items, oldest first, `[{week_start, planned, done, budget}]`, where budget is `plan.hours_budget*60`, or `null` if there is no plan
  - `app.services.progress.roadmap_payload(session, content, today) -> dict`: `{"tracks": [{id, name, color, topics: [{id, name, order, est_hours, status, confidence, done, locked, missing_prereqs: [names], resources: [{id, type, title, ref, url, est_minutes, repeat, done}], (coding only) solved, target, importance, problems}]}]}`
  - Routes: `GET /api/progress`, `GET /api/roadmap`, `PUT /api/topics/{id}/progress {status, confidence?}` (404 unknown, 422 invalid), `PUT /api/resources/{id}/done` and `DELETE /api/resources/{id}/done` (404 unknown) → `{"resource_id", "done"}`, `POST /api/solves/import {lines: [str]}` → `{"imported": [...], "unknown": [...]}`

- [ ] **Step 1: Write the failing tests**

`server/tests/test_progress_routes.py`:
```python
from datetime import date, datetime

from app.content import get_content
from app.models import ActivityDay, Solve, SyncRun, TopicStat
from tests.factories import seed_problems, seed_settings


def seed_solves(session):
    for slug in ("two-sum", "group-anagrams"):
        session.add(Solve(slug=slug, first_solved_at=datetime(2026, 12, 1),
                          last_solved_at=datetime(2026, 12, 1)))
    session.add(TopicStat(date=date(2026, 12, 22), tag_slug="array", solved=2))
    session.add(ActivityDay(date=date(2026, 12, 22), submissions=4))
    session.commit()


def test_progress_payload(auth_client, session):
    seed_settings(session)
    seed_problems(session)
    seed_solves(session)
    body = auth_client.get("/api/progress").json()
    assert body["solved"] == {"All": 2, "Easy": 1, "Medium": 1, "Hard": 0}
    arrays = next(t for t in body["topics"] if t["id"] == "cp-arrays-hashing")
    assert arrays["solved"] == 2 and arrays["unlocked"] is True
    assert body["solved_over_time"] == [{"date": "2026-12-22",
                                         "topics": body["solved_over_time"][0]["topics"]}]
    assert body["solved_over_time"][0]["topics"]["cp-arrays-hashing"] == 2
    assert body["activity"] == [{"date": "2026-12-22", "submissions": 4}]
    prob_total = sum(1 for t in get_content().topics_for("probability")
                     for r in t.resources if not r.repeat)
    prob = next(s for s in body["syllabus"] if s["track"] == "probability")
    assert prob == {"track": "probability", "name": "Probability", "done": 0, "total": prob_total}
    assert len(body["weekly_minutes"]) == 8
    assert body["weekly_minutes"][-1]["week_start"] == "2026-12-21"


def test_progress_prefers_leetcode_totals(auth_client, session):
    seed_settings(session)
    session.add(SyncRun(status="ok", stats={"solved": {"All": 40, "Easy": 25, "Medium": 13,
                                                       "Hard": 2}}))
    session.commit()
    assert auth_client.get("/api/progress").json()["solved"]["All"] == 40


def topic(body, tid):
    return next(t for tr in body["tracks"] for t in tr["topics"] if t["id"] == tid)


def test_roadmap_and_topic_progress(auth_client, session):
    seed_settings(session)
    body = auth_client.get("/api/roadmap").json()
    assert len(body["tracks"]) == 5
    tp = topic(body, "cp-two-pointers")
    assert tp["locked"] is True and tp["missing_prereqs"] == ["Arrays & hashing"]
    resp = auth_client.put("/api/topics/cp-arrays-hashing/progress",
                           json={"status": "done", "confidence": 4})
    assert resp.status_code == 200
    body = auth_client.get("/api/roadmap").json()
    assert topic(body, "cp-two-pointers")["locked"] is False
    arrays = topic(body, "cp-arrays-hashing")
    assert arrays["status"] == "done" and arrays["confidence"] == 4


def test_topic_progress_validation(auth_client):
    assert auth_client.put("/api/topics/nope/progress", json={"status": "done"}).status_code == 404
    assert auth_client.put("/api/topics/prob-counting/progress",
                           json={"status": "finished"}).status_code == 422
    assert auth_client.put("/api/topics/prob-counting/progress",
                           json={"status": "done", "confidence": 6}).status_code == 422


def test_resource_done_toggle(auth_client):
    assert auth_client.put("/api/resources/prob-counting-l1-3/done").json() == {
        "resource_id": "prob-counting-l1-3", "done": True}
    res = topic(auth_client.get("/api/roadmap").json(), "prob-counting")["resources"][0]
    assert res["done"] is True
    assert auth_client.delete("/api/resources/prob-counting-l1-3/done").json()["done"] is False
    assert auth_client.put("/api/resources/nope/done").status_code == 404


def test_solve_import(auth_client):
    resp = auth_client.post("/api/solves/import", json={"lines": [
        "two-sum", "https://leetcode.com/problems/house-robber/", "zzz-not-real"]})
    assert resp.json() == {"imported": ["two-sum", "house-robber"], "unknown": ["zzz-not-real"]}
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_progress_routes.py`
Expected: FAIL (404s, since the routes don't exist yet).

- [ ] **Step 3: Implement the service**

`server/app/services/progress.py`:
```python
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
```

- [ ] **Step 4: Implement routes**

`server/app/routes/progress.py`:
```python
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..models import ResourceDone, TopicProgress
from ..services.progress import progress_payload, roadmap_payload
from ..store import get_settings
from ..timeutil import local_date

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


class TopicProgressBody(BaseModel):
    status: Literal["not_started", "in_progress", "done"]
    confidence: int | None = Field(default=None, ge=1, le=5)


def _today(session, now):
    return local_date(now, get_settings(session).timezone)


@router.get("/progress")
def progress(session: Session = Depends(get_session), content=Depends(get_content_dep),
             now=Depends(get_now)) -> dict:
    return progress_payload(session, content, _today(session, now))


@router.get("/roadmap")
def roadmap(session: Session = Depends(get_session), content=Depends(get_content_dep),
            now=Depends(get_now)) -> dict:
    return roadmap_payload(session, content, _today(session, now))


@router.put("/topics/{topic_id}/progress")
def set_topic_progress(topic_id: str, body: TopicProgressBody,
                       session: Session = Depends(get_session),
                       content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    if topic_id not in content.topics:
        raise HTTPException(status_code=404, detail="Unknown topic")
    row = session.get(TopicProgress, topic_id) or TopicProgress(topic_id=topic_id)
    row.status, row.confidence, row.updated_at = body.status, body.confidence, now
    session.add(row)
    session.commit()
    return {"topic_id": topic_id, "status": row.status, "confidence": row.confidence}


def _require_resource(content, resource_id: str) -> None:
    if content.resource(resource_id) is None:
        raise HTTPException(status_code=404, detail="Unknown resource")


@router.put("/resources/{resource_id}/done")
def mark_resource_done(resource_id: str, session: Session = Depends(get_session),
                       content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    _require_resource(content, resource_id)
    if session.get(ResourceDone, resource_id) is None:
        session.add(ResourceDone(resource_id=resource_id, done_at=now))
        session.commit()
    return {"resource_id": resource_id, "done": True}


@router.delete("/resources/{resource_id}/done")
def unmark_resource_done(resource_id: str, session: Session = Depends(get_session),
                         content=Depends(get_content_dep)) -> dict:
    _require_resource(content, resource_id)
    row = session.get(ResourceDone, resource_id)
    if row is not None:
        session.delete(row)
        session.commit()
    return {"resource_id": resource_id, "done": False}
```

`server/app/routes/solves.py`:
```python
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_leetcode, get_now
from ..sync import import_solves

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


class ImportBody(BaseModel):
    lines: list[str] = Field(max_length=2000)


@router.post("/solves/import")
def import_route(body: ImportBody, session: Session = Depends(get_session),
                 client=Depends(get_leetcode), now=Depends(get_now)) -> dict:
    imported, unknown = import_solves(session, client, body.lines, now)
    return {"imported": imported, "unknown": unknown}
```

Include both routers in `server/app/main.py`.

- [ ] **Step 5: Run tests**

Run: `pytest -q && ruff check .`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add server/app server/tests
git commit -m "feat(server): add progress, roadmap, and solve import routes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 16: Backend CI + README

**Files:**
- Create: `.github/workflows/ci.yml`, `README.md`
- Modify: `server/requirements-dev.txt` (add `uvicorn>=0.32`)

- [ ] **Step 1: Add uvicorn for local dev**

Append `uvicorn>=0.32` to `server/requirements-dev.txt`, then run `pip install -r requirements-dev.txt`.

- [ ] **Step 2: Write CI**

`.github/workflows/ci.yml`:
```yaml
name: CI
on:
  push:
  pull_request:

jobs:
  backend:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: server
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
          cache: pip
          cache-dependency-path: |
            requirements.txt
            server/requirements-dev.txt
      - run: pip install -r requirements-dev.txt
      - run: ruff check .
      - run: pytest -q
```

- [ ] **Step 3: Write README**

`README.md`:
````markdown
# lit

A personal study planner for breaking into quant: it syncs your LeetCode progress, builds weekly plans across coding, probability, stats/linear algebra/ML, brainteasers and mental math, and tracks everything as tasks on a calendar. No AI and no paid APIs. The planner is deterministic and rule-based.

- Design: `docs/superpowers/specs/2026-12-24-lit-design.md`
- Syllabus (edit freely): `server/content/`

## Backend development

```bash
cd server
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env          # set APP_PASSWORD and SESSION_SECRET
alembic upgrade head          # creates server/dev.db (SQLite)
uvicorn app.main:app --reload --port 8000
```

Then open http://localhost:8000/docs for the interactive API.

Tests: `pytest -q` · Lint: `ruff check .`

### Environment variables

| Name | Purpose |
|---|---|
| `APP_PASSWORD` | Login password (required; empty disables login) |
| `SESSION_SECRET` | Signs the session cookie (`python -c "import secrets; print(secrets.token_hex(32))"`) |
| `DATABASE_URL` | Neon Postgres URL in production; empty → local SQLite |
| `CRON_SECRET` | Vercel Cron bearer token for `GET /api/sync` |

### Editing the syllabus

Topics and resources live in `server/content/topics/*.yaml`, and track splits per phase in `server/content/phases.yaml`. The server validates content on startup and in CI (`tests/test_real_content.py`): prereqs must exist, there must be no cycles, minutes must be > 0 and each phase mix must sum to 100.

The frontend and deployment are built in Plan 2.
````

- [ ] **Step 4: Verify the real server end to end**

Run (from `server/`, with `.env` containing `APP_PASSWORD=dev` and a `SESSION_SECRET`):
```bash
rm -f dev.db && alembic upgrade head
uvicorn app.main:app --port 8000 &
sleep 2
curl -s localhost:8000/api/health
curl -s -c /tmp/lit.cookies -X POST localhost:8000/api/login -H 'Content-Type: application/json' -d '{"password":"dev"}'
curl -s -b /tmp/lit.cookies -X POST localhost:8000/api/catalog/refresh
curl -s -b /tmp/lit.cookies localhost:8000/api/next
curl -s -b /tmp/lit.cookies "localhost:8000/api/plans/$(python -c 'from datetime import date,timedelta;d=date.today();print(d-timedelta(days=d.weekday()))')" | head -c 600
kill %1
```
Expected: `{"ok":true}`, `{"authenticated":true}`, `{"problems":41xx}`, three picks from `cp-arrays-hashing`, and a plan JSON with tasks. The catalog refresh makes real requests to LeetCode.

- [ ] **Step 5: Commit**

```bash
git add .github README.md server/requirements-dev.txt
git commit -m "ci: run backend lint and tests; add README

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
