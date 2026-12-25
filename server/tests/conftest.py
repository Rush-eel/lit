import pytest
from fastapi.testclient import TestClient

from app.config import get_config


@pytest.fixture(autouse=True)
def test_env(monkeypatch):
    monkeypatch.setenv("APP_PASSWORD", "test-pass")
    monkeypatch.setenv("SESSION_SECRET", "test-secret")
    monkeypatch.setenv("CRON_SECRET", "cron-secret")
    monkeypatch.setenv("DATABASE_URL", "sqlite://")
    get_config.cache_clear()
    yield
    get_config.cache_clear()


@pytest.fixture
def client():
    from app.main import create_app

    return TestClient(create_app())
