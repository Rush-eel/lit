from fastapi import Depends
from fastapi.testclient import TestClient

from app.auth import COOKIE_NAME, require_auth, require_auth_or_cron
from app.config import get_config


def add_probe_routes(app):
    @app.get("/api/_probe", dependencies=[Depends(require_auth)])
    def probe():
        return {"ok": True}

    @app.get("/api/_cron_probe", dependencies=[Depends(require_auth_or_cron)])
    def cron_probe():
        return {"ok": True}


def test_login_flow(app_instance):
    add_probe_routes(app_instance)
    c = TestClient(app_instance)
    assert c.get("/api/session").json() == {"authenticated": False}
    assert c.get("/api/_probe").status_code == 401
    bad = c.post("/api/login", json={"password": "nope"})
    assert bad.status_code == 401 and bad.json()["detail"] == "Wrong password"
    ok = c.post("/api/login", json={"password": "test-pass"})
    assert ok.status_code == 200 and COOKIE_NAME in ok.cookies
    set_cookie = ok.headers["set-cookie"].lower()
    assert "httponly" in set_cookie and "samesite=lax" in set_cookie
    assert c.get("/api/session").json() == {"authenticated": True}
    assert c.get("/api/_probe").json() == {"ok": True}
    c.post("/api/logout")
    assert c.get("/api/_probe").status_code == 401


def test_tampered_cookie_rejected(app_instance):
    add_probe_routes(app_instance)
    c = TestClient(app_instance)
    c.cookies.set(COOKIE_NAME, "garbage.token.value")
    assert c.get("/api/_probe").status_code == 401


def test_cron_bearer_only_on_cron_routes(app_instance):
    add_probe_routes(app_instance)
    c = TestClient(app_instance)
    auth = {"Authorization": "Bearer cron-secret"}
    assert c.get("/api/_cron_probe", headers=auth).json() == {"ok": True}
    assert c.get("/api/_cron_probe", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert c.get("/api/_probe", headers=auth).status_code == 401


def test_empty_password_config_rejects_everything(app_instance, monkeypatch):
    monkeypatch.setenv("APP_PASSWORD", "")
    get_config.cache_clear()
    c = TestClient(app_instance)
    assert c.post("/api/login", json={"password": ""}).status_code == 401


def test_empty_cron_secret_rejects_bearer(app_instance, monkeypatch):
    add_probe_routes(app_instance)
    monkeypatch.setenv("CRON_SECRET", "")
    get_config.cache_clear()
    c = TestClient(app_instance)
    assert c.get("/api/_cron_probe", headers={"Authorization": "Bearer "}).status_code == 401
