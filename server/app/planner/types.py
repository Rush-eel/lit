from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date, datetime

from ..content import Content

DIFFICULTIES = ("Easy", "Medium", "Hard")
EST_MINUTES = {"Easy": 20, "Medium": 40, "Hard": 60}


@dataclass(frozen=True)
class ProblemInfo:
    slug: str
    title: str
    difficulty: str
    tags: tuple[str, ...]
    paid_only: bool
    ac_rate: float


@dataclass(frozen=True)
class SolveInfo:
    slug: str
    first_solved_at: datetime
    last_solved_at: datetime


@dataclass(frozen=True)
class PlannerSettings:
    weekly_hours: float
    study_days: tuple[int, ...]
    contest_date: date | None = None
    phase2_start_date: date | None = None


@dataclass(frozen=True)
class ExistingTask:
    """A task already in the week that the planner must keep and budget around."""
    date: date
    kind: str
    ref: str | None
    track: str | None
    est_minutes: int
    status: str
    is_custom: bool


@dataclass(frozen=True)
class Snapshot:
    settings: PlannerSettings
    content: Content
    problems: dict[str, ProblemInfo]
    solves: dict[str, SolveInfo]
    tag_solved: dict[str, int]
    topic_status: dict[str, str]
    resources_done: frozenset[str]
    today: date
    # How often each part of a split resource was finished, by task ref.
    sessions_done: Mapping[str, int] = field(default_factory=dict)
    # When each problem in the journal is next due for review.
    reviews: Mapping[str, date] = field(default_factory=dict)


@dataclass(frozen=True)
class FocusTopic:
    track: str
    topic_id: str
    reason: str


@dataclass(frozen=True)
class PlannedTask:
    date: date
    title: str
    kind: str
    ref: str | None
    track: str
    est_minutes: int


@dataclass(frozen=True)
class Pick:
    slug: str
    title: str
    difficulty: str
    topic_id: str
    reason: str


@dataclass
class WeeklyPlan:
    week_start: date
    phase: str
    hours_budget: float
    focus: list[FocusTopic] = field(default_factory=list)
    tasks: list[PlannedTask] = field(default_factory=list)


@dataclass(frozen=True)
class Draft:
    """A task before scheduling assigns it a date."""
    title: str
    kind: str
    ref: str | None
    track: str
    est_minutes: int
    not_before: date | None = None
