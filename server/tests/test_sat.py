from datetime import datetime, timedelta

from sqlmodel import select

from app.models import SatRecord, Task
from app.services.sat import get_sat
from tests.fakes import NOW


def test_the_plan_holds_together():
    d = get_sat()
    ids = [t["id"] for t in d["tasks"]]
    assert len(ids) == len(set(ids))
    problems = [p for g in d["groups"] for p in g["problems"]]
    assert len(problems) == len({p["id"] for p in problems}) == 125
    pages = {"missed", "mistakes"} | {g["id"] for g in d["groups"]}
    mondays = {w["start"] for w in d["weeks"]}
    for t in d["tasks"]:
        assert t["section"] in ("math", "rw", "both") and t["minutes"] > 0
        assert t.get("page") is None or t["page"] in pages
        assert t["date"] - timedelta(days=t["date"].weekday()) in mondays
    assert {t["page"] for t in d["tasks"] if "page" in t} == pages  # every group is in the plan
    assert d["tasks"][-1]["date"] == d["test_date"]


def test_tasks_and_problems_can_be_marked_and_unmarked(auth_client, session):
    body = auth_client.get("/api/sat").json()
    assert (body["test_date"], body["tests"]) == ("2027-03-06", [])
    tid, pid = body["tasks"][0]["id"], body["groups"][0]["problems"][0]["id"]
    for _ in range(2):  # twice is fine
        assert auth_client.put(f"/api/sat/tasks/{tid}").status_code == 200
        assert auth_client.put(f"/api/sat/problems/{pid}", json={"result": "missed"}).status_code == 200
    body = auth_client.get("/api/sat").json()
    assert [t["id"] for t in body["tasks"] if t["done"]] == [tid]
    assert body["groups"][0]["problems"][0]["result"] == "missed"
    assert session.exec(select(Task)).all() == []  # nothing leaks into the main plan
    auth_client.delete(f"/api/sat/tasks/{tid}")
    auth_client.delete(f"/api/sat/problems/{pid}")
    assert session.exec(select(SatRecord)).all() == []
    assert auth_client.put("/api/sat/tasks/nope").status_code == 404
    assert auth_client.put("/api/sat/problems/nope", json={"result": "right"}).status_code == 404


def test_scores(auth_client):
    day = NOW.date()
    test = {"name": "Practice test 7", "date": str(day), "rw": 720, "math": 780}
    r = auth_client.post("/api/sat/tests", json=test)
    assert r.status_code == 201
    assert auth_client.get("/api/sat").json()["tests"] == [{"id": r.json()["id"], **test}]
    for bad in ({"math": 810}, {"rw": 725}, {"date": str(day + timedelta(days=3))}, {"name": ""}):
        assert auth_client.post("/api/sat/tests", json={**test, **bad}).status_code == 422
    assert auth_client.delete(f"/api/sat/mistakes/{r.json()['id']}").status_code == 404
    assert auth_client.delete(f"/api/sat/tests/{r.json()['id']}").status_code == 204


def test_mistakes_come_back_until_they_are_fixed(auth_client, clock):
    start = datetime(2027, 1, 4, 12)
    clock(start)
    body = {"section": "math", "skill": "Algebra", "why": "careless", "source": "", "note": "sign"}
    i = auth_client.post("/api/sat/mistakes", json=body).json()["id"]

    def due():
        return auth_client.get("/api/sat").json()["mistakes"][0]["due"]

    def answer(right):
        auth_client.post(f"/api/sat/mistakes/{i}/redo", json={"right": right})
        return due()

    assert due() == "2027-01-07"
    assert answer(True) == "2027-01-14"
    assert answer(False) == "2027-01-07"
    auth_client.put(f"/api/sat/mistakes/{i}", json={**body, "note": "check the sign"})
    assert due() == "2027-01-07"  # editing keeps the date
    assert [answer(True), answer(True), answer(True)] == ["2027-01-14", "2027-01-25", None]
    assert auth_client.post("/api/sat/mistakes", json={**body, "skill": "Inferences"}).status_code == 422


def test_needs_login(client):
    assert client.get("/api/sat").status_code == 401
