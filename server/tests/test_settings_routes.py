from sqlmodel import select

from app.models import Problem, Solve


def test_settings_require_auth(client):
    assert client.get("/api/settings").status_code == 401


def test_get_default_settings(auth_client):
    body = auth_client.get("/api/settings").json()
    assert body == {"leetcode_username": None, "contest_date": None, "phase2_start_date": None,
                    "weekly_hours": 6.0, "study_days": [1, 2, 3, 4, 5, 6, 7], "timezone": "UTC"}


VALID = {"leetcode_username": "realuser", "contest_date": "2027-03-01",
         "phase2_start_date": None, "weekly_hours": 8, "study_days": [6, 1, 3],
         "timezone": "America/New_York"}


def test_put_settings_validates_and_syncs(auth_client, fake_lc, session):
    resp = auth_client.put("/api/settings", json=VALID)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["study_days"] == [1, 3, 6]
    assert body["phase2_start_date"] == "2027-03-02"
    assert fake_lc.profile_calls == ["realuser", "realuser"]  # validate + sync
    assert session.exec(select(Solve)).first().slug == "two-sum"
    status = auth_client.get("/api/sync/status").json()
    assert status["status"] == "ok"


def test_unchanged_username_does_not_resync(auth_client, fake_lc):
    auth_client.put("/api/settings", json=VALID)
    fake_lc.profile_calls.clear()
    auth_client.put("/api/settings", json={**VALID, "weekly_hours": 10})
    assert fake_lc.profile_calls == []


def test_unknown_username_rejected(auth_client):
    resp = auth_client.put("/api/settings", json={**VALID, "leetcode_username": "nobody"})
    assert resp.status_code == 422 and resp.json()["detail"] == "LeetCode user not found"


def test_bad_values_rejected(auth_client):
    assert auth_client.put("/api/settings", json={**VALID, "study_days": []}).status_code == 422
    assert auth_client.put("/api/settings", json={**VALID, "study_days": [0]}).status_code == 422
    assert auth_client.put("/api/settings", json={**VALID, "weekly_hours": 0}).status_code == 422
    assert auth_client.put("/api/settings", json={**VALID, "timezone": "Mars/Base"}).status_code == 422


def test_sync_routes(auth_client, client):
    auth_client.put("/api/settings", json=VALID)
    run = auth_client.post("/api/sync").json()
    assert run["status"] == "ok" and run["stats"]["solves_added"] == 0
    assert auth_client.get("/api/sync/status").json()["id"] == run["id"]


def test_cron_get_sync_with_bearer(app_instance, fake_lc):
    from fastapi.testclient import TestClient

    c = TestClient(app_instance)
    assert c.get("/api/sync").status_code == 401
    resp = c.get("/api/sync", headers={"Authorization": "Bearer cron-secret"})
    assert resp.status_code == 200
    assert resp.json()["status"] == "error"  # no username configured yet


def test_catalog_refresh(auth_client, session):
    assert auth_client.post("/api/catalog/refresh").json() == {"problems": 3}
    assert session.get(Problem, "house-robber").difficulty == "Medium"


def test_sync_status_empty(auth_client):
    assert auth_client.get("/api/sync/status").json() is None


def test_put_settings_502_when_leetcode_unreachable(auth_client, fake_lc):
    from app.leetcode import LeetCodeError

    def boom(username):
        raise LeetCodeError("down")

    fake_lc.get_profile = boom
    resp = auth_client.put("/api/settings", json=VALID)
    assert resp.status_code == 502 and resp.json()["detail"] == "Could not reach LeetCode"
    assert auth_client.get("/api/settings").json()["leetcode_username"] is None


def test_catalog_refresh_502_when_leetcode_unreachable(auth_client, fake_lc):
    from app.leetcode import LeetCodeError

    def boom():
        raise LeetCodeError("down")

    fake_lc.get_catalog = boom
    resp = auth_client.post("/api/catalog/refresh")
    assert resp.status_code == 502
