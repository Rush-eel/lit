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


def test_vercel_requires_session_secret(monkeypatch):
    import pytest

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.delenv("SESSION_SECRET", raising=False)
    get_config.cache_clear()
    with pytest.raises(RuntimeError, match="SESSION_SECRET must be set in production"):
        get_config()


def test_vercel_rejects_empty_session_secret(monkeypatch):
    import pytest

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("SESSION_SECRET", "")
    get_config.cache_clear()
    with pytest.raises(RuntimeError, match="SESSION_SECRET must be set in production"):
        get_config()


def test_vercel_accepts_real_session_secret(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("SESSION_SECRET", "real")
    get_config.cache_clear()
    config = get_config()
    assert config.secure_cookies is True
    assert config.session_secret == "real"
