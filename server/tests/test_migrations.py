from pathlib import Path

from alembic import command
from alembic.config import Config as AlembicConfig
from sqlalchemy import create_engine, inspect
from sqlmodel import SQLModel

from app.config import get_config
from app.db import get_engine

SERVER_DIR = Path(__file__).resolve().parent.parent


def test_migrations_match_models(tmp_path, monkeypatch):
    db = tmp_path / "m.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db}")
    get_config.cache_clear()
    get_engine.cache_clear()
    cfg = AlembicConfig(str(SERVER_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(SERVER_DIR / "migrations"))
    command.upgrade(cfg, "head")
    get_engine.cache_clear()

    import app.models  # noqa: F401

    insp = inspect(create_engine(f"sqlite:///{db}"))
    migrated = set(insp.get_table_names()) - {"alembic_version"}
    assert migrated == set(SQLModel.metadata.tables)
    for name, table in SQLModel.metadata.tables.items():
        cols = {c["name"] for c in insp.get_columns(name)}
        assert cols == {c.name for c in table.columns}, name
