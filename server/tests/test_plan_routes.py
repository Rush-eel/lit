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
