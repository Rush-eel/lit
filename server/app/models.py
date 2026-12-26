import datetime as dt
from typing import Any

from pydantic import NaiveDatetime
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
    updated_at: NaiveDatetime = Field(default_factory=utcnow)


class Solve(SQLModel, table=True):
    slug: str = Field(primary_key=True)
    first_solved_at: NaiveDatetime
    last_solved_at: NaiveDatetime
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
    updated_at: NaiveDatetime = Field(default_factory=utcnow)


class ResourceDone(SQLModel, table=True):
    __tablename__ = "resource_done"
    resource_id: str = Field(primary_key=True)
    done_at: NaiveDatetime = Field(default_factory=utcnow)


class Plan(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    week_start: dt.date = Field(unique=True, index=True)
    phase: str
    hours_budget: float
    focus: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    generated_at: NaiveDatetime = Field(default_factory=utcnow)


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
    completed_at: NaiveDatetime | None = None
    sort_order: int = 0
    created_at: NaiveDatetime = Field(default_factory=utcnow)


class SyncRun(SQLModel, table=True):
    __tablename__ = "sync_run"
    id: int | None = Field(default=None, primary_key=True)
    started_at: NaiveDatetime = Field(default_factory=utcnow)
    finished_at: NaiveDatetime | None = None
    status: str = "running"  # running | ok | error
    error: str | None = Field(default=None, sa_column=Column(Text))
    stats: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))


class Attempt(SQLModel, table=True):
    """One journal entry: a sitting with a problem, how it went and what to remember."""
    id: int | None = Field(default=None, primary_key=True)
    slug: str = Field(index=True)
    date: dt.date
    outcome: str  # solved | hint | stuck
    tries: int = 1  # submissions it took that day
    minutes: int | None = None
    struggle: str = Field(default="", sa_column=Column(Text, nullable=False))
    improve: str = Field(default="", sa_column=Column(Text, nullable=False))
    idea: str = Field(default="", sa_column=Column(Text, nullable=False))
    created_at: NaiveDatetime = Field(default_factory=utcnow)


class SatRecord(SQLModel, table=True):
    """Everything saved in the SAT section: finished tasks, Bedrock problems, scores and mistakes."""
    __tablename__ = "sat_record"
    __table_args__ = (UniqueConstraint("kind", "ref"),)
    id: int | None = Field(default=None, primary_key=True)
    kind: str  # task | problem | test | mistake
    ref: str | None = None  # the task or problem id; empty for tests and mistakes
    data: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    created_at: NaiveDatetime = Field(default_factory=utcnow)
