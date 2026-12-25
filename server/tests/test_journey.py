from datetime import date, datetime, timedelta

from sqlmodel import select

from app.content import get_content
from app.models import ActivityDay, Plan, ResourceDone, Solve, Task, TopicProgress, TopicStat
from app.services.plans import get_or_create_plan
from tests.factories import MON, WED, seed_problems, seed_settings

PREV = MON - timedelta(days=7)
OLD = MON - timedelta(days=21)


def plan(session, week, **kw):
    p = Plan(week_start=week, phase="phase1", hours_budget=6, focus=[], **kw)
    session.add(p)
    session.commit()
    return p


def task(session, day, status="todo", **kw):
    fields = {"title": "t", "kind": "reading", "est_minutes": 30, **kw}
    if status == "done":
        fields.setdefault("completed_at", datetime.combine(day, datetime.min.time())
                          + timedelta(hours=12))
    t = Task(date=day, status=status, **fields)
    session.add(t)
    session.commit()
    return t


def test_journey_has_every_week_since_the_first_plan(auth_client, session):
    seed_settings(session)
    first = plan(session, OLD)
    task(session, OLD, "done", plan_id=first.id)
    task(session, OLD, "skipped", plan_id=first.id)
    task(session, PREV, plan_id=first.id)
    session.add(TopicProgress(topic_id="prob-counting", status="done",
                              updated_at=datetime(2026, 12, 9, 12)))
    session.add(TopicProgress(topic_id="cp-stack", status="done",
                              updated_at=datetime(2026, 1, 1)))  # before the journey began
    session.commit()
    body = auth_client.get("/api/journey").json()
    weeks = body["weeks"]
    assert [w["week_start"] for w in weeks] == ["2026-11-30", "2026-12-07", "2026-12-14",
                                                "2026-12-21"]
    assert (weeks[0]["done"], weeks[0]["planned"], weeks[0]["tasks_done"]) == (30, 30, 1)
    assert (weeks[2]["done"], weeks[2]["planned"]) == (0, 30)
    assert [[t["id"] for t in w["topics"]] for w in weeks] == [["cp-stack"], ["prob-counting"],
                                                               [], []]


def test_journey_before_any_plan_is_just_this_week_and_creates_nothing(auth_client, session):
    seed_settings(session)
    assert [w["week_start"] for w in auth_client.get("/api/journey").json()["weeks"]] == [str(MON)]
    assert session.exec(select(Plan)).all() == []


def test_topic_finish_dates_come_from_records(auth_client, session):
    seed_settings(session)
    plan(session, OLD)
    counting = get_content().topics["prob-counting"]
    for i, r in enumerate(r for r in counting.resources if not r.repeat):
        session.add(ResourceDone(resource_id=r.id, done_at=datetime(2026, 12, 7 + i, 12)))
    arrays = get_content().topics["cp-arrays-hashing"]
    for day, solved in ((PREV, arrays.target_solved), (MON, arrays.target_solved + 3)):
        session.add(TopicStat(date=day, tag_slug=arrays.lc_tags[0], solved=solved))
    session.commit()
    weeks = auth_client.get("/api/journey").json()["weeks"]
    assert [t["id"] for t in weeks[1]["topics"]] == ["prob-counting"]
    assert [t["id"] for t in weeks[2]["topics"]] == ["cp-arrays-hashing"]


def test_recap(auth_client, session):
    seed_settings(session)
    seed_problems(session)
    p = plan(session, PREV)
    day = PREV + timedelta(days=1)
    task(session, day, "done", plan_id=p.id, kind="lc_problem", ref="two-sum",
         title="Reverse Linked List (Easy)")  # not a "Review: " task, whatever its first letters
    task(session, day, plan_id=p.id)
    # Solved long ago, so reviewing it is not a new solve; an import has no real date.
    task(session, day, "done", kind="lc_problem", ref="valid-anagram", title="Review: Valid Anagram")
    session.add(Solve(slug="valid-anagram", first_solved_at=datetime(2026, 1, 1),
                      last_solved_at=datetime(2026, 12, 15)))
    session.add(Solve(slug="group-anagrams", source="manual",
                      first_solved_at=datetime(2026, 12, 15), last_solved_at=datetime(2026, 12, 15)))
    session.add(Solve(slug="contains-duplicate", first_solved_at=datetime(2026, 12, 16, 12),
                      last_solved_at=datetime(2026, 12, 16, 12)))
    session.add(ActivityDay(date=PREV + timedelta(days=2), submissions=2))
    session.commit()
    body = auth_client.get(f"/api/recap/{PREV}").json()
    assert body["over"] is True
    assert (body["tasks_done"], body["tasks_planned"]) == (2, 3)
    assert (body["done"], body["planned"], body["active_days"]) == (60, 90, 2)
    assert [x["slug"] for x in body["problems"]] == ["contains-duplicate", "two-sum"]
    assert body["grew"]["id"] == "cp-arrays-hashing" and body["grew"]["gain"] == 2
    assert body["next"]["week_start"] == str(MON) and body["next"]["ready"] is False
    assert body["next"]["past"] is False
    assert auth_client.get(f"/api/recap/{OLD}").json()["next"]["past"] is True


def test_recap_growth_uses_leetcode_counts_from_before_the_week(auth_client, session):
    seed_settings(session)
    tag = get_content().topics["cp-arrays-hashing"].lc_tags[0]
    for day, solved in ((PREV - timedelta(days=1), 4), (PREV + timedelta(days=5), 9), (WED, 12)):
        session.add(TopicStat(date=day, tag_slug=tag, solved=solved))
    session.commit()
    grew = auth_client.get(f"/api/recap/{PREV}").json()["grew"]
    assert (grew["gain"], grew["solved"]) == (5, 9)


def test_recap_rejects_other_dates(auth_client, session):
    seed_settings(session)
    assert auth_client.get(f"/api/recap/{WED}").status_code == 422
    assert auth_client.get(f"/api/recap/{MON + timedelta(days=7)}").status_code == 404
    quiet = auth_client.get(f"/api/recap/{PREV}").json()
    assert quiet["tasks_done"] == 0 and quiet["grew"] is None
    assert session.exec(select(Plan)).all() == []


def test_short_day_moves_planned_work_and_undo_puts_it_back(auth_client, session):
    seed_settings(session)
    seed_problems(session)
    session.add(Solve(slug="two-sum", first_solved_at=datetime(2026, 1, 1),
                      last_solved_at=datetime(2026, 1, 1)))
    p = plan(session, MON)
    a = task(session, WED, plan_id=p.id, sort_order=1).id
    b = task(session, WED, plan_id=p.id, sort_order=2).id
    finished = task(session, WED, "done", plan_id=p.id).id
    own = task(session, WED, kind="custom").id
    task(session, WED + timedelta(days=1), plan_id=p.id, est_minutes=45)
    body = auth_client.post("/api/today/short")
    assert body.status_code == 200
    session.expire_all()
    tiny = session.get(Task, body.json()["task_id"])
    assert (tiny.date, tiny.est_minutes, tiny.ref) == (WED, 5, "two-sum")
    assert {session.get(Task, i).date for i in (finished, own)} == {WED}
    # The emptiest later days this week take the work.
    assert session.get(Task, a).date == date(2026, 12, 25)
    assert session.get(Task, b).date == date(2026, 12, 26)
    assert auth_client.post("/api/today/short").status_code == 409

    assert auth_client.post("/api/today/short/undo", json=body.json()).status_code == 204
    session.expire_all()
    assert session.get(Task, a).date == session.get(Task, b).date == WED
    assert session.get(Task, a).sort_order == 1
    assert session.get(Task, body.json()["task_id"]) is None


def test_short_task_counts_for_the_streak(auth_client, session):
    seed_settings(session)
    p = plan(session, MON)
    task(session, WED, plan_id=p.id)
    tid = auth_client.post("/api/today/short").json()["task_id"]
    auth_client.patch(f"/api/tasks/{tid}", json={"status": "done"})
    assert auth_client.get("/api/today").json()["streak"] == 1
    recap = auth_client.get(f"/api/recap/{MON}").json()
    assert recap["problems"] == [] and recap["active_days"] == 1


def test_short_day_on_the_last_study_day_moves_into_next_week(auth_client, session):
    seed_settings(session, study_days=[1, 2, 3])  # today, Wednesday, is the last one
    seed_problems(session)
    p = plan(session, MON)
    moved = task(session, WED, plan_id=p.id, ref="prob-counting-l1-3#1/3", track="probability").id
    assert auth_client.post("/api/today/short").status_code == 200
    session.expire_all()
    nxt = MON + timedelta(days=7)
    assert session.get(Task, moved).date == nxt
    refs = [t.ref for t in session.exec(select(Task).where(Task.date >= nxt)) if t.ref]
    assert len(refs) > 1 and len(refs) == len(set(refs))  # planned around what moved
    # When that week starts, the moved task is still there and still to do.
    later = datetime(2026, 12, 28, 15)
    get_or_create_plan(session, get_content(), nxt, nxt, later)
    session.expire_all()
    assert (session.get(Task, moved).date, session.get(Task, moved).status) == (nxt, "todo")
    # Left undone there, it is carried on again and not forgotten on a past day.
    after = nxt + timedelta(days=7)
    get_or_create_plan(session, get_content(), after, after, later + timedelta(days=7))
    session.expire_all()
    left = session.get(Task, moved)
    assert left.status == "skipped" or left.date >= after
