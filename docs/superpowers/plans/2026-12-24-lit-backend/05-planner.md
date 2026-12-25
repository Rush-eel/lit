# Tasks 9–10: Planner Foundations

The planner is **pure**. It must not import `sqlmodel`, `sqlalchemy`, `httpx`, or read the clock. Everything it needs comes in through a `Snapshot`.

### Task 9: Planner types, phase, budgets

**Files:**
- Create: `server/app/planner/__init__.py`, `server/app/planner/types.py`, `server/app/planner/phase.py`
- Create: `server/tests/planner_factory.py`
- Test: `server/tests/test_planner_phase.py`

**Interfaces:**
- Produces (`app.planner.types`):
  - `DIFFICULTIES = ("Easy", "Medium", "Hard")`, `EST_MINUTES = {"Easy": 20, "Medium": 40, "Hard": 60}`
  - frozen dataclasses: `ProblemInfo(slug, title, difficulty, tags: tuple[str,...], paid_only, ac_rate)`, `SolveInfo(slug, first_solved_at, last_solved_at)`, `PlannerSettings(weekly_hours, study_days: tuple[int,...], contest_date=None, phase2_start_date=None)`, `ExistingTask(date, kind, ref, track, est_minutes, status, is_custom)`, `Snapshot(settings, content, problems: dict[str,ProblemInfo], solves: dict[str,SolveInfo], tag_solved: dict[str,int], topic_status: dict[str,str], resources_done: frozenset[str], today: date)`, `FocusTopic(track, topic_id, reason)`, `PlannedTask(date, title, kind, ref, track, est_minutes)`, `Pick(slug, title, difficulty, topic_id, reason)`
  - mutable dataclass `WeeklyPlan(week_start, phase, hours_budget, focus: list[FocusTopic], tasks: list[PlannedTask])`
- Produces (`app.planner.phase`): `phase_for(settings: PlannerSettings, week_start: date) -> str`, `track_budgets(content, phase, weekly_minutes: float, active: set[str] | None = None) -> dict[str, float]`
- Test factory (`tests.planner_factory`): `TODAY = date(2026, 12, 21)` (Monday), `make_content() -> Content`, `make_problems() -> dict[str, ProblemInfo]`, `make_snapshot(**overrides) -> Snapshot`, `solve(slug, days_ago) -> SolveInfo`.

- [ ] **Step 1: Write the factory**

`server/tests/planner_factory.py`:
```python
from dataclasses import replace
from datetime import date, datetime, timedelta

from app.content import Content, Resource, Topic, Track
from app.planner.types import PlannerSettings, ProblemInfo, Snapshot, SolveInfo

TODAY = date(2026, 12, 21)  # Monday

PHASE_MIX = {
    "phase1": {"coding": 75, "probability": 15, "brainteasers": 10},
    "contest_final": {"coding": 90, "probability": 10},
    "phase2": {"coding": 25, "probability": 35, "stats_linalg_ml": 25, "brainteasers": 10,
               "mental_math": 5},
}


def _res(rid, topic, minutes, repeat=False):
    return Resource(id=rid, topic=topic, type="book", title=f"Read {rid}", ref=rid, url=None,
                    est_minutes=minutes, repeat=repeat)


def make_content() -> Content:
    tracks = {t: Track(id=t, name=t.title(), color="#000") for t in
              ("coding", "probability", "stats_linalg_ml", "brainteasers", "mental_math")}
    topics = [
        Topic(id="cp-a", track="coding", name="Arrays", order=1, prereqs=(), est_hours=4,
              lc_tags=("array",), importance=3, target_solved=10, problems=("a2", "a1")),
        Topic(id="cp-b", track="coding", name="DP", order=2, prereqs=("cp-a",), est_hours=8,
              lc_tags=("dynamic-programming",), importance=5, target_solved=20, problems=("d1",)),
        Topic(id="cp-c", track="coding", name="Graphs", order=3, prereqs=("cp-a",), est_hours=6,
              lc_tags=("graph",), importance=4, target_solved=10),
        Topic(id="p1", track="probability", name="Counting", order=1, prereqs=(), est_hours=3,
              resources=(_res("r1", "p1", 60), _res("r2", "p1", 90))),
        Topic(id="p2", track="probability", name="Bayes", order=2, prereqs=("p1",), est_hours=3,
              resources=(_res("r3", "p2", 120),)),
        Topic(id="s1", track="stats_linalg_ml", name="MLE", order=1, prereqs=("p2",),
              est_hours=3, resources=(_res("rs1", "s1", 100),)),
        Topic(id="b1", track="brainteasers", name="Puzzles", order=1, prereqs=(), est_hours=2,
              resources=(_res("rb1", "b1", 60), _res("rb2", "b1", 30, repeat=True))),
        Topic(id="m1", track="mental_math", name="Drills", order=1, prereqs=(), est_hours=1,
              resources=(_res("rm1", "m1", 15, repeat=True),)),
    ]
    return Content(tracks=tracks, topics={t.id: t for t in topics}, phase_mix=PHASE_MIX)


def _p(slug, diff, tag, ac, paid=False):
    return ProblemInfo(slug=slug, title=slug.upper(), difficulty=diff, tags=(tag,),
                       paid_only=paid, ac_rate=ac)


def make_problems() -> dict[str, ProblemInfo]:
    items = (
        [_p(f"a{i}", "Easy", "array", 90 - i) for i in range(1, 7)]
        + [_p(f"am{i}", "Medium", "array", 60 - i) for i in range(1, 5)]
        + [_p("ah1", "Hard", "array", 30), _p("a-paid", "Easy", "array", 99, paid=True)]
        + [_p("d1", "Easy", "dynamic-programming", 80)]
        + [_p(f"d{i}", "Medium", "dynamic-programming", 70 - i) for i in range(2, 6)]
        + [_p("dh1", "Hard", "dynamic-programming", 35)]
        + [_p("g1", "Easy", "graph", 75), _p("g2", "Medium", "graph", 55)]
    )
    return {p.slug: p for p in items}


def solve(slug: str, days_ago: int) -> SolveInfo:
    at = datetime.combine(TODAY, datetime.min.time()) - timedelta(days=days_ago)
    return SolveInfo(slug=slug, first_solved_at=at, last_solved_at=at)


def make_snapshot(**overrides) -> Snapshot:
    base = Snapshot(
        settings=PlannerSettings(weekly_hours=10, study_days=(1, 2, 3, 4, 5)),
        content=make_content(), problems=make_problems(), solves={}, tag_solved={},
        topic_status={}, resources_done=frozenset(), today=TODAY,
    )
    return replace(base, **overrides)
```

- [ ] **Step 2: Write the failing tests**

`server/tests/test_planner_phase.py`:
```python
from datetime import date

import pytest

from app.planner.phase import phase_for, track_budgets
from app.planner.types import PlannerSettings
from tests.planner_factory import make_content

S = PlannerSettings(weekly_hours=10, study_days=(1, 2, 3, 4, 5),
                    contest_date=date(2027, 3, 1), phase2_start_date=date(2027, 3, 2))


@pytest.mark.parametrize("week,expected", [
    (date(2027, 2, 8), "phase1"),
    (date(2027, 2, 15), "contest_final"),   # contest - 14 days
    (date(2027, 3, 1), "contest_final"),    # contest week, before phase 2 start
    (date(2027, 3, 8), "phase2"),
])
def test_phase_boundaries(week, expected):
    assert phase_for(S, week) == expected


def test_no_dates_is_phase1():
    assert phase_for(PlannerSettings(weekly_hours=5, study_days=(1,)), date(2030, 1, 7)) == "phase1"


def test_phase2_without_contest():
    s = PlannerSettings(weekly_hours=5, study_days=(1,), phase2_start_date=date(2027, 1, 4))
    assert phase_for(s, date(2027, 1, 4)) == "phase2"
    assert phase_for(s, date(2026, 12, 28)) == "phase1"


def test_budgets_follow_mix():
    assert track_budgets(make_content(), "phase1", 600) == {
        "coding": 450, "probability": 90, "brainteasers": 60}


def test_inactive_tracks_redistributed_proportionally():
    b = track_budgets(make_content(), "phase1", 600, active={"coding", "probability"})
    assert b == {"coding": 500, "probability": 100}


def test_no_active_tracks():
    assert track_budgets(make_content(), "phase1", 600, active=set()) == {}
```

- [ ] **Step 3: Run to verify failure**

Run: `pytest -q tests/test_planner_phase.py`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.planner'`.

- [ ] **Step 4: Implement**

`server/app/planner/types.py`:
```python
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
```

`server/app/planner/phase.py`:
```python
from datetime import date, timedelta

from ..content import Content
from .types import PlannerSettings

CONTEST_FINAL_DAYS = 14


def phase_for(settings: PlannerSettings, week_start: date) -> str:
    if settings.phase2_start_date and week_start >= settings.phase2_start_date:
        return "phase2"
    if settings.contest_date and week_start >= settings.contest_date - timedelta(
            days=CONTEST_FINAL_DAYS):
        return "contest_final"
    return "phase1"


def track_budgets(content: Content, phase: str, weekly_minutes: float,
                  active: set[str] | None = None) -> dict[str, float]:
    mix = {t: p for t, p in content.phase_mix[phase].items() if p > 0}
    if active is not None:
        mix = {t: p for t, p in mix.items() if t in active}
    total = sum(mix.values())
    if not total:
        return {}
    return {t: weekly_minutes * p / total for t, p in mix.items()}
```

`server/app/planner/__init__.py`:
```python
"""Pure, deterministic weekly planner. No DB, network, or clock access."""
```

- [ ] **Step 5: Run tests**

Run: `pytest -q tests/test_planner_phase.py && ruff check .`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add server/app/planner server/tests/planner_factory.py server/tests/test_planner_phase.py
git commit -m "feat(planner): add planner types, phase detection, and track budgets

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Focus selection

**Files:**
- Create: `server/app/planner/focus.py`
- Test: `server/tests/test_planner_focus.py`

**Interfaces:**
- Consumes: `Snapshot`, `Topic`, factory (Task 9).
- Produces (`app.planner.focus`):
  - `solved_in_topic(snap, topic) -> int`: max of (max `tag_solved` over `lc_tags`) and (count of solves whose problem has any of `lc_tags` OR whose slug is in the topic's curated `problems` list)
  - `last_practiced` uses the same solve set (tag match OR curated slug)
  - `last_practiced(snap, topic) -> datetime | None`
  - `topic_done(snap, topic) -> bool`
  - `prereq_satisfied(snap, topic_id) -> bool`, `missing_prereqs(snap, topic) -> list[str]`
  - `@dataclass(frozen=True) ScoredTopic(topic: Topic, score: float, solved: int, reason: str)`
  - `rank_coding_topics(snap) -> list[ScoredTopic]` (eligible only, best first, ties by `order`)
  - `quant_topic_queue(snap, track) -> list[tuple[Topic, str]]` (topic, reason), focus first

**Rules (spec §7.2 plus planning refinements):**
- Coding: `weakness = 1 - min(solved/target, 1)`, `staleness = 1 if never else min(days/14, 1)`, `score = importance*weakness + staleness`.
- Coding prereq satisfied: status `done` or `solved >= 0.4 * target`. Coding topic done: status `done` or `solved >= target`.
- Non-coding topic done: status `done` or (has ≥1 non-repeat resource and all non-repeat resources are done). A topic with only repeat resources is never auto-done.
- Quant queue: `in_progress` topics that are not done (by `order`), then not-done topics whose prereqs are satisfied (by `order`), with no duplicates.
- Reasons: coding `"{name}: {solved}/{target} target solved · contest weight {importance}/5 · {recency}"`, where recency is `not practiced yet`, `practiced today`, `last practiced 1 day ago` or `last practiced N days ago`. Quant: `"{name}: in progress · {done}/{total} resources done"`, `"{name}: next in syllabus · {done}/{total} resources done"`, or `"{name}: weekly drill"` (no non-repeat resources).

- [ ] **Step 1: Write the failing tests**

`server/tests/test_planner_focus.py`:
```python
from dataclasses import replace

from app.planner.focus import (last_practiced, missing_prereqs, quant_topic_queue,
                               rank_coding_topics, solved_in_topic, topic_done)
from tests.planner_factory import make_snapshot, solve


def ids(scored):
    return [s.topic.id for s in scored]


def test_only_unlocked_topics_ranked():
    ranked = rank_coding_topics(make_snapshot())
    assert ids(ranked) == ["cp-a"]
    assert ranked[0].score == 4.0
    assert ranked[0].reason == "Arrays: 0/10 target solved · contest weight 3/5 · not practiced yet"


def test_progress_unlocks_and_reorders():
    ranked = rank_coding_topics(make_snapshot(tag_solved={"array": 4}))
    assert ids(ranked) == ["cp-b", "cp-c", "cp-a"]
    assert [round(s.score, 2) for s in ranked] == [6.0, 5.0, 2.8]


def test_staleness_uses_last_solve():
    snap = make_snapshot(tag_solved={"array": 4}, solves={"a1": solve("a1", 3)})
    a = next(s for s in rank_coding_topics(snap) if s.topic.id == "cp-a")
    assert round(a.score, 3) == round(3 * 0.6 + 3 / 14, 3)
    assert a.reason.endswith("last practiced 3 days ago")


def test_manual_done_status_unlocks_prereq():
    snap = make_snapshot(topic_status={"cp-a": "done"})
    assert set(ids(rank_coding_topics(snap))) == {"cp-a", "cp-b", "cp-c"}


def test_solved_counts_from_solves_when_higher():
    snap = make_snapshot(tag_solved={"array": 1},
                         solves={s: solve(s, 1) for s in ("a1", "a2", "a3")})
    assert solved_in_topic(snap, snap.content.topics["cp-a"]) == 3


def test_curated_solves_count_without_tag():
    # d1 is tagged dynamic-programming, not graph, but is curated for this topic
    snap = make_snapshot(solves={"d1": solve("d1", 2)})
    topic = replace(snap.content.topics["cp-c"], problems=("d1",))
    assert solved_in_topic(snap, topic) == 1
    assert last_practiced(snap, topic) == snap.solves["d1"].last_solved_at


def test_ties_break_by_order():
    # cp-b: 5 * (1 - 4/20) + 1 = 5.0 ; cp-c: 4 * 1 + 1 = 5.0 ; cp-a: 3 * 0 + 1 = 1.0
    snap = make_snapshot(tag_solved={"array": 10, "dynamic-programming": 4})
    ranked = rank_coding_topics(snap)
    assert [round(s.score, 6) for s in ranked] == [5.0, 5.0, 1.0]
    assert ids(ranked) == ["cp-b", "cp-c", "cp-a"]


def test_quant_queue_progression():
    snap = make_snapshot()
    assert [t.id for t, _ in quant_topic_queue(snap, "probability")] == ["p1"]
    assert quant_topic_queue(snap, "probability")[0][1] == \
        "Counting: next in syllabus · 0/2 resources done"
    done = make_snapshot(resources_done=frozenset({"r1", "r2"}))
    assert topic_done(done, done.content.topics["p1"])
    assert [t.id for t, _ in quant_topic_queue(done, "probability")] == ["p2"]


def test_in_progress_first_even_if_locked():
    snap = make_snapshot(topic_status={"p2": "in_progress"})
    queue = quant_topic_queue(snap, "probability")
    assert [t.id for t, _ in queue] == ["p2", "p1"]
    assert queue[0][1] == "Bayes: in progress · 0/1 resources done"


def test_repeat_only_topic_never_done():
    snap = make_snapshot()
    m1 = snap.content.topics["m1"]
    assert not topic_done(snap, m1)
    assert quant_topic_queue(snap, "mental_math") == [(m1, "Drills: weekly drill")]


def test_cross_track_prereq_and_missing_list():
    snap = make_snapshot()
    s1 = snap.content.topics["s1"]
    assert quant_topic_queue(snap, "stats_linalg_ml") == []
    assert missing_prereqs(snap, s1) == ["p2"]
    unlocked = make_snapshot(resources_done=frozenset({"r1", "r2", "r3"}))
    assert [t.id for t, _ in quant_topic_queue(unlocked, "stats_linalg_ml")] == ["s1"]
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_planner_focus.py`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.planner.focus'`.

- [ ] **Step 3: Implement**

`server/app/planner/focus.py`:
```python
from dataclasses import dataclass
from datetime import datetime

from ..content import Topic
from .types import Snapshot

PREREQ_FRACTION = 0.4
STALE_DAYS = 14


def _topic_solves(snap: Snapshot, topic: Topic):
    """Solves that count for a topic: tag match, or listed in the topic's curated problems."""
    tags = set(topic.lc_tags)
    curated = set(topic.problems)
    for s in snap.solves.values():
        p = snap.problems.get(s.slug)
        if s.slug in curated or (p is not None and tags.intersection(p.tags)):
            yield s


def solved_in_topic(snap: Snapshot, topic: Topic) -> int:
    from_stats = max((snap.tag_solved.get(t, 0) for t in topic.lc_tags), default=0)
    from_solves = sum(1 for _ in _topic_solves(snap, topic))
    return max(from_stats, from_solves)


def last_practiced(snap: Snapshot, topic: Topic) -> datetime | None:
    return max((s.last_solved_at for s in _topic_solves(snap, topic)), default=None)


def _nonrepeat(topic: Topic):
    return [r for r in topic.resources if not r.repeat]


def topic_done(snap: Snapshot, topic: Topic) -> bool:
    if snap.topic_status.get(topic.id) == "done":
        return True
    if topic.track == "coding":
        return solved_in_topic(snap, topic) >= topic.target_solved
    resources = _nonrepeat(topic)
    return bool(resources) and all(r.id in snap.resources_done for r in resources)


def prereq_satisfied(snap: Snapshot, topic_id: str) -> bool:
    topic = snap.content.topics[topic_id]
    if snap.topic_status.get(topic_id) == "done":
        return True
    if topic.track == "coding":
        return solved_in_topic(snap, topic) >= PREREQ_FRACTION * topic.target_solved
    return topic_done(snap, topic)


def missing_prereqs(snap: Snapshot, topic: Topic) -> list[str]:
    return [p for p in topic.prereqs if not prereq_satisfied(snap, p)]


@dataclass(frozen=True)
class ScoredTopic:
    topic: Topic
    score: float
    solved: int
    reason: str


def _recency(days: int | None) -> str:
    if days is None:
        return "not practiced yet"
    if days <= 0:
        return "practiced today"
    return f"last practiced {days} day{'s' if days != 1 else ''} ago"


def rank_coding_topics(snap: Snapshot) -> list[ScoredTopic]:
    scored: list[ScoredTopic] = []
    for topic in snap.content.topics_for("coding"):
        if missing_prereqs(snap, topic):
            continue
        solved = solved_in_topic(snap, topic)
        weakness = 1 - min(solved / topic.target_solved, 1)
        last = last_practiced(snap, topic)
        days = None if last is None else (snap.today - last.date()).days
        staleness = 1.0 if days is None else min(max(days, 0) / STALE_DAYS, 1.0)
        reason = (f"{topic.name}: {solved}/{topic.target_solved} target solved · "
                  f"contest weight {topic.importance}/5 · {_recency(days)}")
        scored.append(ScoredTopic(topic, topic.importance * weakness + staleness, solved, reason))
    return sorted(scored, key=lambda s: (-s.score, s.topic.order))


def _quant_reason(snap: Snapshot, topic: Topic, label: str) -> str:
    resources = _nonrepeat(topic)
    if not resources:
        return f"{topic.name}: weekly drill"
    done = sum(1 for r in resources if r.id in snap.resources_done)
    return f"{topic.name}: {label} · {done}/{len(resources)} resources done"


def quant_topic_queue(snap: Snapshot, track: str) -> list[tuple[Topic, str]]:
    topics = snap.content.topics_for(track)
    queue: list[tuple[Topic, str]] = []
    seen: set[str] = set()
    for t in topics:
        if snap.topic_status.get(t.id) == "in_progress" and not topic_done(snap, t):
            queue.append((t, _quant_reason(snap, t, "in progress")))
            seen.add(t.id)
    for t in topics:
        if t.id in seen or topic_done(snap, t) or missing_prereqs(snap, t):
            continue
        queue.append((t, _quant_reason(snap, t, "next in syllabus")))
    return queue
```

- [ ] **Step 4: Run tests**

Run: `pytest -q tests/test_planner_focus.py && ruff check .`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add server/app/planner/focus.py server/tests/test_planner_focus.py
git commit -m "feat(planner): rank coding topics and build quant topic queues

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
