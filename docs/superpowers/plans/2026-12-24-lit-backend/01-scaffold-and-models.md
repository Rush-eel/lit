# Tasks 1–2: Scaffold and Models

### Task 1: Scaffold server, config, DB, health route

**Files:**
- Create: `requirements.txt`, `.gitignore`, `server/pyproject.toml`, `server/requirements-dev.txt`, `server/.env.example`
- Create: `server/app/__init__.py` (empty), `server/app/config.py`, `server/app/db.py`, `server/app/timeutil.py`, `server/app/main.py`
- Test: `server/tests/conftest.py`, `server/tests/test_health.py`

**Interfaces:**
- Produces: `get_config() -> Config` (fields `app_password, session_secret, database_url, cron_secret, secure_cookies`, cached; tests call `get_config.cache_clear()`), `get_engine()`, `get_session()` (FastAPI dependency yielding `sqlmodel.Session`), `utcnow() -> datetime`, `today_in(tz: str) -> date`, `week_start_of(d: date) -> date`, `create_app() -> FastAPI`, module-level `app`.

- [ ] **Step 1: Create root files**

`requirements.txt`:
```
fastapi>=0.115
sqlmodel>=0.0.22
alembic>=1.14
httpx>=0.28
itsdangerous>=2.2
pyyaml>=6.0
psycopg[binary]>=3.2
tzdata>=2024.1
```

`.gitignore`:
```
node_modules/
dist/
.venv/
__pycache__/
*.pyc
.pytest_cache/
.ruff_cache/
server/.env
*.db
.vercel
.DS_Store
```

`server/requirements-dev.txt`:
```
-r ../requirements.txt
pytest>=8.3
ruff>=0.8
```

`server/pyproject.toml`:
```toml
[tool.pytest.ini_options]
pythonpath = ["."]
testpaths = ["tests"]

[tool.ruff]
line-length = 100
target-version = "py312"
```

`server/.env.example`:
```
APP_PASSWORD=change-me
SESSION_SECRET=generate-with-python-secrets-token-hex
# Leave empty to use local SQLite (server/dev.db)
DATABASE_URL=
CRON_SECRET=
```

- [ ] **Step 2: Create venv and install**

Run: `cd server && python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt`
Expected: installs without errors.

- [ ] **Step 3: Write the failing test**

`server/tests/conftest.py`:
```python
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
```

`server/tests/test_health.py`:
```python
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
```

- [ ] **Step 4: Run to verify failure**

Run: `pytest -q`
Expected: FAIL / errors with `ModuleNotFoundError: No module named 'app.config'`.

- [ ] **Step 5: Implement**

`server/app/config.py`:
```python
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv() -> None:
    env_file = SERVER_DIR / ".env"
    if not env_file.exists():
        return
    for raw in env_file.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


def _normalize_db_url(url: str) -> str:
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


@dataclass(frozen=True)
class Config:
    app_password: str
    session_secret: str
    database_url: str
    cron_secret: str
    secure_cookies: bool


@lru_cache
def get_config() -> Config:
    _load_dotenv()
    db_url = os.environ.get("DATABASE_URL", "").strip() or f"sqlite:///{SERVER_DIR / 'dev.db'}"
    return Config(
        app_password=os.environ.get("APP_PASSWORD", ""),
        session_secret=os.environ.get("SESSION_SECRET", "dev-insecure-secret"),
        database_url=_normalize_db_url(db_url),
        cron_secret=os.environ.get("CRON_SECRET", ""),
        secure_cookies=os.environ.get("VERCEL", "") == "1",
    )
```

`server/app/db.py`:
```python
from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine
from sqlmodel import Session, create_engine

from .config import get_config


@lru_cache
def get_engine() -> Engine:
    url = get_config().database_url
    kwargs: dict = {"pool_pre_ping": True}  # reconnects after Neon cold starts
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    return create_engine(url, **kwargs)


def get_session() -> Iterator[Session]:
    with Session(get_engine()) as session:
        yield session
```

`server/app/timeutil.py`:
```python
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo


def utcnow() -> datetime:
    """Naive UTC datetime; the only clock source for stored timestamps."""
    return datetime.now(UTC).replace(tzinfo=None)


def today_in(tz: str) -> date:
    return datetime.now(ZoneInfo(tz)).date()


def week_start_of(d: date) -> date:
    return d - timedelta(days=d.weekday())
```

`server/app/main.py`:
```python
from fastapi import FastAPI


def create_app() -> FastAPI:
    app = FastAPI(title="lit")

    @app.get("/api/health")
    def health() -> dict:
        return {"ok": True}

    return app


app = create_app()
```

- [ ] **Step 6: Run tests**

Run: `pytest -q && ruff check .`
Expected: 3 passed; ruff clean.

- [ ] **Step 7: Commit**

```bash
git add requirements.txt .gitignore server
git commit -m "feat(server): scaffold FastAPI app with config, db, and health route

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Models + Alembic initial migration

**Files:**
- Create: `server/app/models.py`, `server/alembic.ini`, `server/migrations/` (via `alembic init`, then edit `env.py`, `script.py.mako`)
- Modify: `server/tests/conftest.py` (add `engine`, `session`; make `client` use test DB)
- Test: `server/tests/test_models.py`, `server/tests/test_migrations.py`

**Interfaces:**
- Produces tables (SQLModel classes, import from `app.models`): `AppSettings` (table `settings`, single row `id=1`), `Problem`, `Solve`, `TopicStat`, `ActivityDay`, `TopicProgress`, `ResourceDone`, `Plan`, `Task`, `SyncRun`. Field names exactly as below.
- Fixtures: `engine`, `session` (a `sqlmodel.Session` on in-memory SQLite), `client` (TestClient whose `get_session` uses that engine).

- [ ] **Step 1: Write the failing tests**

Replace `server/tests/conftest.py`:
```python
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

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
```

`server/tests/test_models.py`:
```python
from datetime import date, datetime

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import AppSettings, Plan, Problem, SyncRun, Task, TopicStat


def test_settings_defaults(session):
    session.add(AppSettings())
    session.commit()
    s = session.get(AppSettings, 1)
    assert s.weekly_hours == 6.0
    assert s.study_days == [1, 2, 3, 4, 5, 6, 7]
    assert s.timezone == "UTC"
    assert s.leetcode_username is None


def test_problem_tags_roundtrip(session):
    session.add(Problem(slug="two-sum", title="Two Sum", difficulty="Easy", tags=["array"]))
    session.commit()
    assert session.get(Problem, "two-sum").tags == ["array"]


def test_topic_stat_unique_per_day(session):
    session.add(TopicStat(date=date(2026, 1, 1), tag_slug="array", solved=3))
    session.add(TopicStat(date=date(2026, 1, 1), tag_slug="array", solved=4))
    with pytest.raises(IntegrityError):
        session.commit()


def test_plan_and_task(session):
    plan = Plan(week_start=date(2026, 12, 21), phase="phase1", hours_budget=6, focus=[])
    session.add(plan)
    session.commit()
    task = Task(plan_id=plan.id, date=date(2026, 12, 22), title="Two Sum", kind="lc_problem",
                ref="two-sum", track="coding", est_minutes=20)
    session.add(task)
    session.commit()
    assert task.status == "todo"
    assert isinstance(task.created_at, datetime)


def test_sync_run_defaults(session):
    run = SyncRun()
    session.add(run)
    session.commit()
    assert run.status == "running" and run.stats == {}
```

`server/tests/test_migrations.py`:
```python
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
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_models.py`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.models'`.

- [ ] **Step 3: Implement models**

`server/app/models.py`:
```python
import datetime as dt
from typing import Any

from sqlalchemy import JSON, Column, Text, UniqueConstraint
from sqlmodel import Field, SQLModel

from .timeutil import utcnow


class AppSettings(SQLModel, table=True):
    __tablename__ = "settings"
    id: int = Field(default=1, primary_key=True)
    leetcode_username: str | None = None
    contest_date: dt.date | None = None
    phase2_start_date: dt.date | None = None
    weekly_hours: float = 6.0
    study_days: list[int] = Field(
        default_factory=lambda: [1, 2, 3, 4, 5, 6, 7], sa_column=Column(JSON, nullable=False)
    )
    timezone: str = "UTC"


class Problem(SQLModel, table=True):
    slug: str = Field(primary_key=True)
    frontend_id: str = ""
    title: str
    difficulty: str  # "Easy" | "Medium" | "Hard"
    tags: list[str] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    paid_only: bool = False
    ac_rate: float = 0.0
    updated_at: dt.datetime = Field(default_factory=utcnow)


class Solve(SQLModel, table=True):
    slug: str = Field(primary_key=True)
    first_solved_at: dt.datetime
    last_solved_at: dt.datetime
    source: str = "sync"  # "sync" | "manual"


class TopicStat(SQLModel, table=True):
    __tablename__ = "topic_stat"
    __table_args__ = (UniqueConstraint("date", "tag_slug"),)
    id: int | None = Field(default=None, primary_key=True)
    date: dt.date = Field(index=True)
    tag_slug: str
    solved: int


class ActivityDay(SQLModel, table=True):
    __tablename__ = "activity_day"
    date: dt.date = Field(primary_key=True)
    submissions: int


class TopicProgress(SQLModel, table=True):
    __tablename__ = "topic_progress"
    topic_id: str = Field(primary_key=True)
    status: str = "not_started"  # not_started | in_progress | done
    confidence: int | None = None
    updated_at: dt.datetime = Field(default_factory=utcnow)


class ResourceDone(SQLModel, table=True):
    __tablename__ = "resource_done"
    resource_id: str = Field(primary_key=True)
    done_at: dt.datetime = Field(default_factory=utcnow)


class Plan(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    week_start: dt.date = Field(unique=True, index=True)
    phase: str
    hours_budget: float
    focus: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    generated_at: dt.datetime = Field(default_factory=utcnow)


class Task(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    plan_id: int | None = Field(default=None, foreign_key="plan.id", index=True)
    date: dt.date = Field(index=True)
    title: str
    kind: str  # lc_problem | reading | practice | custom
    ref: str | None = None
    track: str | None = None
    est_minutes: int = 30
    status: str = "todo"  # todo | done | skipped
    completed_at: dt.datetime | None = None
    sort_order: int = 0
    created_at: dt.datetime = Field(default_factory=utcnow)


class SyncRun(SQLModel, table=True):
    __tablename__ = "sync_run"
    id: int | None = Field(default=None, primary_key=True)
    started_at: dt.datetime = Field(default_factory=utcnow)
    finished_at: dt.datetime | None = None
    status: str = "running"  # running | ok | error
    error: str | None = Field(default=None, sa_column=Column(Text))
    stats: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
```

- [ ] **Step 4: Run model tests**

Run: `pytest -q tests/test_models.py tests/test_health.py`
Expected: all pass.

- [ ] **Step 5: Initialize Alembic**

Run: `alembic init migrations`

Edit `server/alembic.ini`: ensure `script_location = migrations` and `prepend_sys_path = .`; delete the `sqlalchemy.url = ...` line.

Replace `server/migrations/env.py`:
```python
from logging.config import fileConfig

from alembic import context
from sqlmodel import SQLModel

from app import models  # noqa: F401  (registers tables)
from app.config import get_config
from app.db import get_engine

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = SQLModel.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=get_config().database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        render_as_batch=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    with get_engine().connect() as connection:
        context.configure(
            connection=connection, target_metadata=target_metadata, render_as_batch=True
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
```

In `server/migrations/script.py.mako`, add `import sqlmodel` directly under `import sqlalchemy as sa`.

- [ ] **Step 6: Generate and apply the initial migration**

Run: `rm -f dev.db && alembic revision --autogenerate -m "initial schema" && alembic upgrade head`
Expected: a file in `migrations/versions/` creating all 10 tables; upgrade succeeds.

- [ ] **Step 7: Run all tests**

Run: `pytest -q && ruff check .`
Expected: all pass (ruff may flag the generated migration; if so add `extend-exclude = ["migrations"]` under `[tool.ruff]` in `pyproject.toml`).

- [ ] **Step 8: Commit**

```bash
git add server
git commit -m "feat(server): add database models and initial Alembic migration

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
