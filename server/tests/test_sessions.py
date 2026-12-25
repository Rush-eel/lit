from datetime import date

from sqlmodel import select

from app.content import get_content, session_refs, split_ref
from app.models import ResourceDone, Task
from app.planner.quant import quant_drafts
from app.services.plans import get_or_create_plan, regenerate_plan
from tests.factories import MON, WED, seed_problems, seed_settings
from tests.planner_factory import make_snapshot
from tests.test_plan_service import NOW

LECTURES = "prob-counting-l1-3"  # 150 min


def test_session_refs_split_only_long_one_off_resources():
    c = get_content()
    assert session_refs(c.resource(LECTURES)) == [f"{LECTURES}#{i}/3" for i in (1, 2, 3)]
    assert session_refs(c.resource("mm-zetamac")) == ["mm-zetamac"]
    assert split_ref(f"{LECTURES}#2/3") == (LECTURES, 2, 3)
    assert split_ref("two-sum") == ("two-sum", 1, 1)


def test_planner_schedules_sessions_in_order():
    snap = make_snapshot(resources_done=frozenset({"r1"}))  # next is r2: 90 min
    _, drafts = quant_drafts(snap, "probability", 45, set())
    assert [(d.ref, d.est_minutes, d.title) for d in drafts] == [
        ("r2#1/2", 45, "Read r2 (part 1 of 2)")]
    snap = make_snapshot(resources_done=frozenset({"r1"}), sessions_done={"r2#1/2": 1})
    _, drafts = quant_drafts(snap, "probability", 45, set())
    assert [d.ref for d in drafts] == ["r2#2/2"]


def test_unticked_resource_is_planned_again_from_the_start():
    snap = make_snapshot(resources_done=frozenset({"r1"}),
                         sessions_done={"r2#1/2": 1, "r2#2/2": 1})
    assert quant_drafts(snap, "probability", 45, set())[1][0].ref == "r2#1/2"


def test_session_minutes_add_up():
    c = get_content()
    for t in c.topics.values():
        for r in t.resources:
            assert r.repeat or r.est_minutes / len(session_refs(r)) <= 75, r.id


def add(session, ref, **kw):
    t = Task(date=WED, title="t", kind="reading", ref=ref, track="probability", est_minutes=50, **kw)
    session.add(t)
    session.commit()
    return t.id


def test_resource_is_done_only_after_every_session(auth_client, session):
    ids = [add(session, ref) for ref in session_refs(get_content().resource(LECTURES))]

    def set_status(i, status):
        body = auth_client.patch(f"/api/tasks/{ids[i]}", json={"status": status}).json()
        assert body["url"].startswith("https://")
        session.expire_all()
        return session.get(ResourceDone, LECTURES) is not None

    assert [set_status(0, "done"), set_status(2, "done"), set_status(1, "done")] == [
        False, False, True]
    assert set_status(1, "todo") is False


def test_undoing_a_session_keeps_a_roadmap_tick(auth_client, session):
    tid = add(session, f"{LECTURES}#1/3")
    auth_client.put(f"/api/resources/{LECTURES}/done")
    auth_client.patch(f"/api/tasks/{tid}", json={"status": "done"})
    auth_client.patch(f"/api/tasks/{tid}", json={"status": "todo"})
    session.expire_all()
    assert session.get(ResourceDone, LECTURES) is not None


def test_session_refs_are_not_resource_ids(auth_client):
    assert auth_client.put(f"/api/resources/{LECTURES}%231/done").status_code == 404


def test_full_week_fits_the_budget_and_next_week_continues(session):
    seed_settings(session)
    seed_problems(session)
    plan = get_or_create_plan(session, get_content(), MON, MON, NOW)

    def refs():
        return [t.ref for t in session.exec(select(Task).where(Task.plan_id == plan.id))
                if t.track == "probability"]

    assert refs() == [f"{LECTURES}#1/3"]
    tasks = session.exec(select(Task)).all()
    assert sum(t.est_minutes for t in tasks) <= 6 * 60 + 60
    next(t for t in tasks if t.ref == f"{LECTURES}#1/3").status = "done"
    session.commit()
    regenerate_plan(session, get_content(), MON, MON, NOW)
    assert refs().count(f"{LECTURES}#1/3") == 1
    ahead = get_or_create_plan(session, get_content(), date(2026, 12, 28), MON, NOW)
    nxt = [t.ref for t in session.exec(select(Task).where(Task.plan_id == ahead.id))
           if t.track == "probability"]
    assert nxt == [f"{LECTURES}#2/3"]


def test_redoing_an_unticked_resource_marks_it_done_again(auth_client, session):
    def finish_round():
        states = []
        for ref in session_refs(get_content().resource(LECTURES)):
            auth_client.patch(f"/api/tasks/{add(session, ref)}", json={"status": "done"})
            session.expire_all()
            states.append(session.get(ResourceDone, LECTURES) is not None)
        return states

    assert finish_round() == [False, False, True]
    auth_client.delete(f"/api/resources/{LECTURES}/done")
    assert finish_round() == [False, False, True]


def test_redoing_an_unsplit_resource_marks_it_done_again(auth_client, session):
    rid = next(r.id for t in get_content().topics.values() for r in t.resources
               if not r.repeat and r.est_minutes <= 75)
    for _ in range(2):
        auth_client.patch(f"/api/tasks/{add(session, rid)}", json={"status": "done"})
        session.expire_all()
        assert session.get(ResourceDone, rid) is not None
        auth_client.delete(f"/api/resources/{rid}/done")


def test_second_round_continues_in_order():
    snap = make_snapshot(resources_done=frozenset({"r1"}), sessions_done={"r2#1/2": 2, "r2#2/2": 1})
    assert quant_drafts(snap, "probability", 45, set())[1][0].ref == "r2#2/2"
