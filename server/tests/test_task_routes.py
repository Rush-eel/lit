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


def test_streak_uses_user_timezone_not_utc(auth_client, session):
    # NOW is 2026-12-23 15:00 UTC = 2026-12-24 00:00 in Tokyo, so local today is the 24th.
    # The task was completed 2026-12-23 20:00 UTC = 2026-12-24 05:00 Tokyo (local "today").
    # Taken as a UTC date it would be the 23rd, which would hide the activity gap logic:
    # the 23rd (Tokyo) is covered by an ActivityDay, so the correct streak is 2, not 1.
    seed_settings(session, timezone="Asia/Tokyo")
    session.add(ActivityDay(date=date(2026, 12, 23), submissions=2))
    session.add(Task(date=date(2026, 12, 24), title="x", kind="custom", est_minutes=20,
                     status="done", completed_at=datetime(2026, 12, 23, 20, 0)))
    session.commit()
    body = auth_client.get("/api/today").json()
    assert body["date"] == "2026-12-24"
    assert body["streak"] == 2


def test_deleting_done_task_unmarks_resource(auth_client, session):
    tid = add(session, kind="reading", ref="prob-counting-l1-3", track="probability")
    auth_client.patch(f"/api/tasks/{tid}", json={"status": "done"})
    assert session.get(ResourceDone, "prob-counting-l1-3") is not None
    assert auth_client.delete(f"/api/tasks/{tid}").status_code == 204
    session.expire_all()
    assert session.get(ResourceDone, "prob-counting-l1-3") is None


def test_skipping_a_done_task_unmarks_resource(auth_client, session):
    tid = add(session, kind="reading", ref="prob-counting-l1-3", track="probability")
    auth_client.patch(f"/api/tasks/{tid}", json={"status": "done"})
    skipped = auth_client.patch(f"/api/tasks/{tid}", json={"status": "skipped"}).json()
    assert skipped["completed_at"] is None
    session.expire_all()
    assert session.get(ResourceDone, "prob-counting-l1-3") is None
