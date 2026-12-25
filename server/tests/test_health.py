from datetime import date

from app.config import get_config
from app.timeutil import week_start_of


def test_health(client):
    assert client.get("/api/health").json() == {"ok": True}


def test_week_start_is_monday():
    assert week_start_of(date(2026, 12, 24)) == date(2026, 12, 21)  # Thu -> Mon
    assert week_start_of(date(2026, 12, 21)) == date(2026, 12, 21)


def test_postgres_url_normalized(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@host/db?sslmode=require")
    get_config.cache_clear()
    assert get_config().database_url == "postgresql+psycopg://u:p@host/db?sslmode=require"
