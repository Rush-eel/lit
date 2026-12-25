import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.config import get_config


@pytest.fixture(autouse=True)
def test_env(monkeypatch, tmp_path):
    monkeypatch.setattr("app.config.SERVER_DIR", tmp_path)  # ignore the developer's server/.env
    monkeypatch.setenv("APP_PASSWORD", "test-pass")
    monkeypatch.setenv("SESSION_SECRET", "test-secret")
    monkeypatch.setenv("CRON_SECRET", "cron-secret")
    monkeypatch.setenv("DATABASE_URL", "sqlite://")
    monkeypatch.delenv("VERCEL", raising=False)
    get_config.cache_clear()
    yield
    get_config.cache_clear()


@pytest.fixture
def engine():
    import app.models  # noqa: F401  (registers tables)

    eng = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    SQLModel.metadata.create_all(eng)
    return eng


@pytest.fixture
def session(engine):
    with Session(engine) as s:
        yield s


@pytest.fixture
def app_instance(engine):
    from app.db import get_session
    from app.main import create_app

    app = create_app()

    def _session():
        with Session(engine) as s:
            yield s

    app.dependency_overrides[get_session] = _session
    return app


@pytest.fixture
def client(app_instance):
    return TestClient(app_instance)


@pytest.fixture(autouse=True)
def no_login_delay(monkeypatch):
    monkeypatch.setattr("app.auth.FAILED_LOGIN_DELAY", 0)


@pytest.fixture
def fake_lc(app_instance):
    from app.deps import get_leetcode, get_now
    from tests.fakes import NOW, FakeLeetCode

    fake = FakeLeetCode()
    app_instance.dependency_overrides[get_leetcode] = lambda: fake
    app_instance.dependency_overrides[get_now] = lambda: NOW
    return fake


@pytest.fixture
def auth_client(client, fake_lc):
    resp = client.post("/api/login", json={"password": "test-pass"})
    assert resp.status_code == 200
    return client


@pytest.fixture
def clock(app_instance, fake_lc):
    """Sets the time the app sees."""
    from app.deps import get_now

    def set_to(now):
        app_instance.dependency_overrides[get_now] = lambda: now

    return set_to
