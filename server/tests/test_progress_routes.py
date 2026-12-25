from datetime import date, datetime

from app.content import get_content
from app.leetcode import LeetCodeError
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


def test_solve_import_reports_leetcode_outage(auth_client, fake_lc, monkeypatch):
    def down(slug):
        raise LeetCodeError("boom")
    monkeypatch.setattr(fake_lc, "get_question", down)
    resp = auth_client.post("/api/solves/import", json={"lines": ["zzz-not-cached"]})
    assert resp.status_code == 502 and resp.json()["detail"] == "Could not reach LeetCode"
