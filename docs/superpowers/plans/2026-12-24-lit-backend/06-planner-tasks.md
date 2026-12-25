# Tasks 11–12: Planner Task Generation, Scheduling, Assembly

### Task 11: Coding + quant task generation

**Files:**
- Modify: `server/app/planner/types.py` (add `Draft`)
- Create: `server/app/planner/coding.py`, `server/app/planner/quant.py`
- Test: `server/tests/test_planner_coding.py`, `server/tests/test_planner_quant.py`

**Interfaces:**
- Consumes: `rank_coding_topics`, `ScoredTopic`, `quant_topic_queue` (Task 10); factory (Task 9).
- Produces:
  - `app.planner.types.Draft(title, kind, ref, track, est_minutes)`: frozen, an undated task
  - `app.planner.coding`: `PRACTICE_REF = "timed-set"`, `PRACTICE_MINUTES = 90`, `REVIEW_AGE_DAYS = 21`, `difficulty_mix(solved) -> dict[str,float]`, `effective_mix(mix, available: set[str]) -> dict[str,float]`, `candidate_queues(snap, topic, excluded: set[str]) -> dict[str, list[ProblemInfo]]` (keys = all of `DIFFICULTIES`), `pick_problems(queues, budget, mix) -> list[ProblemInfo]`, `practice_draft() -> Draft`, `review_drafts(snap, ranked, budget, excluded) -> list[Draft]`, `coding_drafts(snap, budget, excluded, phase, include_practice) -> tuple[list[FocusTopic], list[Draft]]`
  - `app.planner.quant`: `quant_drafts(snap, track, budget, excluded) -> tuple[FocusTopic | None, list[Draft]]`
- Task titles: new problem `"{title} ({difficulty})"`; review `"Review: {title} ({difficulty})"`; practice `"Timed set: 3 problems in 90 min (LeetCode virtual contest)"`; resource = `resource.title`. Resource kind: `practice` if `resource.type == "practice"` else `reading`.

- [ ] **Step 1: Add `Draft` to types**

Append to `server/app/planner/types.py`:
```python
@dataclass(frozen=True)
class Draft:
    """A task before scheduling assigns it a date."""
    title: str
    kind: str
    ref: str | None
    track: str
    est_minutes: int
```

- [ ] **Step 2: Write the failing tests**

`server/tests/test_planner_coding.py`:
```python
from app.planner.coding import (PRACTICE_REF, candidate_queues, coding_drafts, difficulty_mix,
                                effective_mix, pick_problems)
from tests.planner_factory import make_snapshot, solve


def test_difficulty_mix_thresholds():
    assert difficulty_mix(0) == {"Easy": 0.7, "Medium": 0.3, "Hard": 0.0}
    assert difficulty_mix(5) == {"Easy": 0.2, "Medium": 0.7, "Hard": 0.1}
    assert difficulty_mix(15) == {"Easy": 0.0, "Medium": 0.65, "Hard": 0.35}


def test_effective_mix_moves_missing_share_to_neighbors():
    assert effective_mix({"Easy": 0.7, "Medium": 0.3, "Hard": 0.0}, {"Medium"}) == {"Medium": 1.0}
    m = effective_mix({"Easy": 0.2, "Medium": 0.7, "Hard": 0.1}, {"Easy", "Medium"})
    assert m == {"Easy": 0.2, "Medium": 0.7999999999999999} or m == {"Easy": 0.2, "Medium": 0.8}
    assert effective_mix({"Easy": 1.0}, set()) == {}


def test_candidates_curated_first_then_by_acceptance():
    snap = make_snapshot(solves={"a3": solve("a3", 1)})
    q = candidate_queues(snap, snap.content.topics["cp-a"], excluded={"a5"})
    assert [p.slug for p in q["Easy"]] == ["a2", "a1", "a4", "a6"]  # no solved/paid/excluded
    assert [p.slug for p in q["Medium"]] == ["am1", "am2", "am3", "am4"]
    assert [p.slug for p in q["Hard"]] == ["ah1"]


def test_pick_problems_follows_mix():
    snap = make_snapshot()
    q = candidate_queues(snap, snap.content.topics["cp-a"], set())
    picks = pick_problems(q, 120, {"Easy": 0.7, "Medium": 0.3, "Hard": 0.0})
    assert [p.slug for p in picks] == ["a2", "a1", "a3", "a4", "am1"]
    assert pick_problems(q, 10, {"Easy": 1.0}) == []


def test_phase1_drafts_with_practice():
    focus, drafts = coding_drafts(make_snapshot(), 450, set(), "phase1", include_practice=True)
    assert [f.topic_id for f in focus] == ["cp-a"]
    assert drafts[0].ref == PRACTICE_REF and drafts[0].est_minutes == 90
    problems = [d for d in drafts if d.kind == "lc_problem"]
    assert len(problems) == 10  # all 6 easy + 4 medium array problems fit in 360 min
    assert len({d.ref for d in problems}) == 10
    assert "a-paid" not in {d.ref for d in problems}
    assert problems[0].title == "A2 (Easy)"


def test_phase2_has_no_practice():
    _, drafts = coding_drafts(make_snapshot(), 200, set(), "phase2", include_practice=True)
    assert PRACTICE_REF not in {d.ref for d in drafts}


def test_reviews_old_solves_first():
    snap = make_snapshot(solves={"a1": solve("a1", 30), "a2": solve("a2", 5)})
    _, drafts = coding_drafts(snap, 450, set(), "phase2", include_practice=False)
    assert drafts[0].title == "Review: A1 (Easy)" and drafts[0].ref == "a1"
    refs = [d.ref for d in drafts]
    assert refs.count("a1") == 1 and "a2" not in refs


def test_two_focus_topics_split_budget():
    snap = make_snapshot(tag_solved={"array": 4})
    focus, drafts = coding_drafts(snap, 200, set(), "phase2", include_practice=False)
    assert [f.topic_id for f in focus] == ["cp-b", "cp-c"]
    refs = {d.ref for d in drafts}
    assert "d1" in refs and "g1" in refs


def test_excluded_refs_not_replanned():
    _, drafts = coding_drafts(make_snapshot(), 450, {"a2"}, "phase2", include_practice=False)
    assert "a2" not in {d.ref for d in drafts}
```

`server/tests/test_planner_quant.py`:
```python
from app.planner.quant import quant_drafts
from tests.planner_factory import make_snapshot


def refs(drafts):
    return [d.ref for d in drafts]


def test_resources_in_order_until_budget():
    focus, drafts = quant_drafts(make_snapshot(), "probability", 100, set())
    assert focus.topic_id == "p1"
    assert refs(drafts) == ["r1"]  # r2 (90) does not fit in the remaining 40
    assert drafts[0].kind == "reading" and drafts[0].title == "Read r1"


def test_oversized_first_resource_still_added():
    _, drafts = quant_drafts(make_snapshot(), "probability", 30, set())
    assert refs(drafts) == ["r1"]


def test_zero_budget_adds_nothing():
    assert quant_drafts(make_snapshot(), "probability", 0, set())[1] == []


def test_done_and_excluded_resources_skipped():
    snap = make_snapshot(resources_done=frozenset({"r1"}))
    assert refs(quant_drafts(snap, "probability", 100, set())[1]) == ["r2"]
    assert refs(quant_drafts(make_snapshot(), "probability", 100, {"r1"})[1]) == ["r2"]


def test_repeat_resources_always_eligible():
    snap = make_snapshot(resources_done=frozenset({"rm1"}))
    focus, drafts = quant_drafts(snap, "mental_math", 30, set())
    assert focus.reason == "Drills: weekly drill" and refs(drafts) == ["rm1"]


def test_empty_queue():
    assert quant_drafts(make_snapshot(), "stats_linalg_ml", 100, set()) == (None, [])
```

- [ ] **Step 3: Run to verify failure**

Run: `pytest -q tests/test_planner_coding.py tests/test_planner_quant.py`
Expected: FAIL with `ModuleNotFoundError`.

- [ ] **Step 4: Implement coding**

`server/app/planner/coding.py`:
```python
from ..content import Topic
from .focus import ScoredTopic, rank_coding_topics
from .types import DIFFICULTIES, EST_MINUTES, Draft, FocusTopic, ProblemInfo, Snapshot

PRACTICE_REF = "timed-set"
PRACTICE_MINUTES = 90
PRACTICE_TITLE = "Timed set: 3 problems in 90 min (LeetCode virtual contest)"
REVIEW_AGE_DAYS = 21
PRACTICE_PHASES = ("phase1", "contest_final")
_NEIGHBORS = {"Easy": ("Medium",), "Medium": ("Easy", "Hard"), "Hard": ("Medium",)}


def difficulty_mix(solved: int) -> dict[str, float]:
    if solved < 5:
        return {"Easy": 0.7, "Medium": 0.3, "Hard": 0.0}
    if solved < 15:
        return {"Easy": 0.2, "Medium": 0.7, "Hard": 0.1}
    return {"Easy": 0.0, "Medium": 0.65, "Hard": 0.35}


def effective_mix(mix: dict[str, float], available: set[str]) -> dict[str, float]:
    """Move the share of difficulties with no candidates to available neighbours."""
    m = {d: s for d, s in mix.items() if s > 0}
    for d in DIFFICULTIES:
        if d not in m or d in available:
            continue
        share = m.pop(d)
        targets = [n for n in _NEIGHBORS[d] if n in available] or \
                  [n for n in DIFFICULTIES if n in available]
        for n in targets:
            m[n] = m.get(n, 0.0) + share / len(targets)
    return {d: s for d, s in m.items() if d in available}


def candidate_queues(snap: Snapshot, topic: Topic, excluded: set[str]
                     ) -> dict[str, list[ProblemInfo]]:
    tags = set(topic.lc_tags)
    curated = [snap.problems[s] for s in topic.problems if s in snap.problems]
    catalog = sorted((p for p in snap.problems.values() if tags.intersection(p.tags)),
                     key=lambda p: (-p.ac_rate, p.slug))
    queues: dict[str, list[ProblemInfo]] = {d: [] for d in DIFFICULTIES}
    seen: set[str] = set()
    for p in curated + catalog:
        if (p.slug in seen or p.paid_only or p.slug in snap.solves or p.slug in excluded
                or p.difficulty not in queues):
            continue
        seen.add(p.slug)
        queues[p.difficulty].append(p)
    return queues


def pick_problems(queues: dict[str, list[ProblemInfo]], budget: float,
                  mix: dict[str, float]) -> list[ProblemInfo]:
    """Greedy: always add the difficulty furthest below its share, while it fits."""
    mix = effective_mix(mix, {d for d, q in queues.items() if q})
    used = {d: 0 for d in DIFFICULTIES}
    idx = {d: 0 for d in DIFFICULTIES}
    remaining = budget
    picked: list[ProblemInfo] = []
    while True:
        options = [d for d in DIFFICULTIES
                   if mix.get(d, 0) > 0 and idx[d] < len(queues[d]) and EST_MINUTES[d] <= remaining]
        if not options:
            return picked
        d = min(options, key=lambda d: ((used[d] + EST_MINUTES[d]) / mix[d], DIFFICULTIES.index(d)))
        picked.append(queues[d][idx[d]])
        idx[d] += 1
        used[d] += EST_MINUTES[d]
        remaining -= EST_MINUTES[d]


def _problem_draft(p: ProblemInfo, prefix: str = "") -> Draft:
    return Draft(title=f"{prefix}{p.title} ({p.difficulty})", kind="lc_problem", ref=p.slug,
                 track="coding", est_minutes=EST_MINUTES[p.difficulty])


def practice_draft() -> Draft:
    return Draft(title=PRACTICE_TITLE, kind="practice", ref=PRACTICE_REF, track="coding",
                 est_minutes=PRACTICE_MINUTES)


def review_drafts(snap: Snapshot, ranked: list[ScoredTopic], budget: float,
                  excluded: set[str]) -> list[Draft]:
    count = 2 if budget >= 300 else 1 if budget >= 60 else 0
    if not count:
        return []

    def topic_index(p: ProblemInfo) -> int:
        for i, st in enumerate(ranked):
            if set(st.topic.lc_tags).intersection(p.tags):
                return i
        return len(ranked)

    old = []
    for s in snap.solves.values():
        p = snap.problems.get(s.slug)
        if (p is None or p.paid_only or s.slug in excluded
                or (snap.today - s.last_solved_at.date()).days <= REVIEW_AGE_DAYS):
            continue
        old.append((topic_index(p), s.last_solved_at, p))
    old.sort(key=lambda x: (x[0], x[1], x[2].slug))
    return [_problem_draft(p, "Review: ") for _, _, p in old[:count]]


def coding_drafts(snap: Snapshot, budget: float, excluded: set[str], phase: str,
                  include_practice: bool) -> tuple[list[FocusTopic], list[Draft]]:
    drafts: list[Draft] = []
    excluded = set(excluded)
    remaining = budget
    if include_practice and phase in PRACTICE_PHASES and remaining >= PRACTICE_MINUTES:
        drafts.append(practice_draft())
        remaining -= PRACTICE_MINUTES

    ranked = rank_coding_topics(snap)
    reviews = review_drafts(snap, ranked, remaining, excluded)
    drafts += reviews
    remaining -= sum(d.est_minutes for d in reviews)
    excluded |= {d.ref for d in reviews if d.ref}

    chosen = [st for st in ranked if any(candidate_queues(snap, st.topic, excluded).values())][:2]
    focus: list[FocusTopic] = []
    per_topic = remaining / len(chosen) if chosen else 0
    for st in chosen:
        queues = candidate_queues(snap, st.topic, excluded)  # excludes earlier topic's picks
        picks = pick_problems(queues, per_topic, difficulty_mix(st.solved))
        excluded |= {p.slug for p in picks}
        focus.append(FocusTopic(track="coding", topic_id=st.topic.id, reason=st.reason))
        drafts += [_problem_draft(p) for p in picks]
    return focus, drafts
```

- [ ] **Step 5: Implement quant**

`server/app/planner/quant.py`:
```python
from .focus import quant_topic_queue
from .types import Draft, FocusTopic, Snapshot


def quant_drafts(snap: Snapshot, track: str, budget: float, excluded: set[str]
                 ) -> tuple[FocusTopic | None, list[Draft]]:
    queue = quant_topic_queue(snap, track)
    if not queue:
        return None, []
    first, reason = queue[0]
    focus = FocusTopic(track=track, topic_id=first.id, reason=reason)
    drafts: list[Draft] = []
    remaining = budget
    if remaining <= 0:
        return focus, drafts
    for topic, _ in queue:
        for r in topic.resources:
            if r.id in excluded or (not r.repeat and r.id in snap.resources_done):
                continue
            if r.est_minutes > remaining and drafts:
                return focus, drafts  # keep syllabus order: stop at the first that doesn't fit
            drafts.append(Draft(title=r.title, kind="practice" if r.type == "practice" else "reading",
                                ref=r.id, track=track, est_minutes=r.est_minutes))
            remaining -= r.est_minutes
            if remaining <= 0:
                return focus, drafts
    return focus, drafts
```

- [ ] **Step 6: Run tests**

Run: `pytest -q tests/test_planner_coding.py tests/test_planner_quant.py && ruff check .`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add server/app/planner server/tests/test_planner_coding.py server/tests/test_planner_quant.py
git commit -m "feat(planner): generate coding problem and quant resource tasks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Scheduling, `generate_plan`, `next_picks`

**Files:**
- Create: `server/app/planner/schedule.py`, `server/app/planner/generate.py`
- Modify: `server/app/planner/__init__.py` (public exports)
- Test: `server/tests/test_planner_schedule.py`, `server/tests/test_planner_generate.py`

**Interfaces:**
- Produces:
  - `app.planner.schedule`: `study_dates(week_start, study_days, from_date) -> list[date]`, `schedule(drafts, dates, daily_capacity, kept: list[ExistingTask]) -> list[PlannedTask]`
  - `app.planner.generate`: `generate_plan(snap, week_start, existing: list[ExistingTask] = ()) -> WeeklyPlan`, `next_picks(snap, n=3) -> list[Pick]`
  - `app.planner` re-exports: `generate_plan`, `next_picks`, `phase_for`, `PRACTICE_REF`, and all types from `types.py`

**Rules:**
- Daily capacity = weekly minutes ÷ number of study days in the whole week.
- Only dates ≥ max(week_start, today) are schedulable.
- Kept non-custom tasks use up capacity on their day and budget in their track.
- Budgets are scaled to the remaining capacity when they exceed it.
- Practice goes on the last schedulable date. Everything else is interleaved by track (in `TRACK_IDS` order) and placed on the earliest date with room, or on the emptiest date if none has room.
- Active tracks = tracks with share > 0 in the phase mix, minus non-coding tracks with an empty topic queue.
- `next_picks`: round-robin over the top-2 ranked coding topics. Each topic's candidates are ordered by its difficulty preference (share descending, ties Easy→Hard), then queue order. Each pick's reason is the topic's reason.

- [ ] **Step 1: Write the failing tests**

`server/tests/test_planner_schedule.py`:
```python
from datetime import date

from app.planner.coding import practice_draft
from app.planner.schedule import schedule, study_dates
from app.planner.types import Draft, ExistingTask

MON = date(2026, 12, 21)
WEEK = [date(2026, 12, d) for d in range(21, 26)]  # Mon-Fri


def d(track, minutes, ref):
    return Draft(title=ref, kind="reading", ref=ref, track=track, est_minutes=minutes)


def test_study_dates():
    assert study_dates(MON, (1, 3, 5), MON) == [date(2026, 12, 21), date(2026, 12, 23),
                                                date(2026, 12, 25)]
    assert study_dates(MON, (1, 3, 5), date(2026, 12, 22)) == [date(2026, 12, 23),
                                                               date(2026, 12, 25)]


def test_tracks_interleaved_and_capacity_respected():
    drafts = [d("coding", 40, f"c{i}") for i in range(4)] + [d("probability", 60, "p0"),
                                                              d("probability", 60, "p1")]
    tasks = schedule(drafts, WEEK, 120, [])
    monday = [t for t in tasks if t.date == MON]
    assert {t.track for t in monday} == {"coding", "probability"}
    for day in WEEK:
        assert sum(t.est_minutes for t in tasks if t.date == day) <= 120
    assert len(tasks) == 6


def test_practice_on_last_date():
    tasks = schedule([practice_draft(), d("coding", 40, "c")], WEEK, 120, [])
    assert next(t for t in tasks if t.ref == "timed-set").date == WEEK[-1]


def test_overflow_goes_to_emptiest_day():
    tasks = schedule([d("coding", 100, "a"), d("coding", 200, "big")], WEEK[:2], 120, [])
    assert next(t for t in tasks if t.ref == "big").date == WEEK[1]


def test_kept_tasks_use_capacity_but_custom_do_not():
    kept = [ExistingTask(MON, "lc_problem", "x", "coding", 120, "done", False),
            ExistingTask(WEEK[1], "custom", None, None, 120, "todo", True)]
    tasks = schedule([d("coding", 40, "c")], WEEK, 120, kept)
    assert tasks[0].date == WEEK[1]


def test_no_dates():
    assert schedule([d("coding", 40, "c")], [], 120, []) == []
```

`server/tests/test_planner_generate.py`:
```python
from datetime import date

from app.planner import PRACTICE_REF, generate_plan, next_picks
from app.planner.types import ExistingTask, PlannerSettings
from tests.planner_factory import TODAY, make_snapshot

MON = TODAY
FRI = date(2026, 12, 25)


def minutes(plan, track=None):
    return sum(t.est_minutes for t in plan.tasks if track is None or t.track == track)


def test_basic_phase1_week():
    plan = generate_plan(make_snapshot(), MON)
    assert plan.phase == "phase1" and plan.hours_budget == 10
    assert [(f.track, f.topic_id) for f in plan.focus] == [
        ("coding", "cp-a"), ("probability", "p1"), ("brainteasers", "b1")]
    assert all(MON <= t.date <= FRI for t in plan.tasks)
    assert next(t for t in plan.tasks if t.ref == PRACTICE_REF).date == FRI
    assert minutes(plan, "coding") == 90 + 6 * 20 + 4 * 40
    assert [t.ref for t in plan.tasks if t.track == "probability"] == ["r1"]
    assert [t.ref for t in plan.tasks if t.track == "brainteasers"] == ["rb1"]
    assert minutes(plan) <= 600


def test_midweek_only_future_days_and_scaled():
    wed = date(2026, 12, 23)
    plan = generate_plan(make_snapshot(today=wed), MON)
    assert all(t.date >= wed for t in plan.tasks)
    assert minutes(plan, "coding") <= 3 * 120 * 0.75 + 60  # scaled budget + one task of slack


def test_existing_tasks_not_replanned_and_budgeted():
    kept = [ExistingTask(MON, "lc_problem", "a2", "coding", 20, "done", False),
            ExistingTask(MON, "practice", PRACTICE_REF, "coding", 90, "done", False)]
    plan = generate_plan(make_snapshot(), MON, kept)
    refs = [t.ref for t in plan.tasks]
    assert "a2" not in refs and PRACTICE_REF not in refs


def test_phase2_unlocked_tracks():
    s = PlannerSettings(weekly_hours=10, study_days=(1, 2, 3, 4, 5),
                        phase2_start_date=date(2026, 12, 1))
    snap = make_snapshot(settings=s, resources_done=frozenset({"r1", "r2", "r3"}))
    plan = generate_plan(snap, MON)
    assert plan.phase == "phase2"
    tracks = {f.track for f in plan.focus}
    assert tracks == {"coding", "stats_linalg_ml", "brainteasers", "mental_math"}
    assert PRACTICE_REF not in [t.ref for t in plan.tasks]


def test_locked_track_budget_redistributed():
    s = PlannerSettings(weekly_hours=10, study_days=(1, 2, 3, 4, 5),
                        phase2_start_date=date(2026, 12, 1))
    plan = generate_plan(make_snapshot(settings=s), MON)
    assert "stats_linalg_ml" not in {f.track for f in plan.focus}
    assert not [t for t in plan.tasks if t.track == "stats_linalg_ml"]


def test_next_picks_single_topic():
    picks = next_picks(make_snapshot())
    assert [p.slug for p in picks] == ["a2", "a1", "a3"]
    assert picks[0].topic_id == "cp-a" and picks[0].reason.startswith("Arrays: 0/10")


def test_next_picks_round_robin_two_topics():
    picks = next_picks(make_snapshot(tag_solved={"array": 4}))
    assert [p.slug for p in picks] == ["d1", "g1", "d2"]
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_planner_schedule.py tests/test_planner_generate.py`
Expected: FAIL with `ModuleNotFoundError` / `ImportError`.

- [ ] **Step 3: Implement schedule**

`server/app/planner/schedule.py`:
```python
from datetime import date, timedelta

from ..content import TRACK_IDS
from .coding import PRACTICE_REF
from .types import Draft, ExistingTask, PlannedTask


def study_dates(week_start: date, study_days: tuple[int, ...] | list[int],
                from_date: date) -> list[date]:
    days = (week_start + timedelta(days=wd - 1) for wd in sorted(study_days))
    return [d for d in days if d >= from_date]


def _interleave(drafts: list[Draft]) -> list[Draft]:
    queues = {t: [d for d in drafts if d.track == t] for t in TRACK_IDS}
    out: list[Draft] = []
    while any(queues.values()):
        for t in TRACK_IDS:
            if queues[t]:
                out.append(queues[t].pop(0))
    return out


def _task(day: date, d: Draft) -> PlannedTask:
    return PlannedTask(date=day, title=d.title, kind=d.kind, ref=d.ref, track=d.track,
                       est_minutes=d.est_minutes)


def schedule(drafts: list[Draft], dates: list[date], daily_capacity: float,
             kept: list[ExistingTask]) -> list[PlannedTask]:
    if not dates:
        return []
    cap = {d: float(daily_capacity) for d in dates}
    for t in kept:
        if not t.is_custom and t.date in cap:
            cap[t.date] -= t.est_minutes
    out: list[PlannedTask] = []
    for d in drafts:
        if d.ref == PRACTICE_REF:
            cap[dates[-1]] -= d.est_minutes
            out.append(_task(dates[-1], d))
    for d in _interleave([d for d in drafts if d.ref != PRACTICE_REF]):
        day = next((x for x in dates if cap[x] >= d.est_minutes), None)
        if day is None:
            day = max(dates, key=lambda x: (cap[x], -dates.index(x)))
        cap[day] -= d.est_minutes
        out.append(_task(day, d))
    return sorted(out, key=lambda t: t.date)  # stable: keeps interleaved order within a day
```

- [ ] **Step 4: Implement generate**

`server/app/planner/generate.py`:
```python
from collections import defaultdict
from datetime import date

from ..content import TRACK_IDS
from .coding import PRACTICE_REF, candidate_queues, coding_drafts, difficulty_mix, effective_mix
from .focus import quant_topic_queue, rank_coding_topics
from .phase import phase_for, track_budgets
from .quant import quant_drafts
from .schedule import schedule, study_dates
from .types import DIFFICULTIES, ExistingTask, Pick, Snapshot, WeeklyPlan


def generate_plan(snap: Snapshot, week_start: date,
                  existing: list[ExistingTask] | tuple = ()) -> WeeklyPlan:
    s = snap.settings
    content = snap.content
    phase = phase_for(s, week_start)
    weekly = s.weekly_hours * 60
    all_dates = study_dates(week_start, s.study_days, week_start)
    dates = study_dates(week_start, s.study_days, max(week_start, snap.today))
    daily = weekly / len(all_dates) if all_dates else 0.0

    kept = [t for t in existing if not t.is_custom]
    kept_by_track: dict[str, float] = defaultdict(float)
    kept_by_day: dict[date, float] = defaultdict(float)
    for t in kept:
        if t.track:
            kept_by_track[t.track] += t.est_minutes
        kept_by_day[t.date] += t.est_minutes
    capacity_left = sum(max(daily - kept_by_day[d], 0) for d in dates)

    mix_tracks = [t for t, pct in content.phase_mix[phase].items() if pct > 0]
    active = {t for t in mix_tracks if t == "coding" or quant_topic_queue(snap, t)}
    budgets = track_budgets(content, phase, weekly, active)
    remaining = {t: max(b - kept_by_track[t], 0.0) for t, b in budgets.items()}
    total = sum(remaining.values())
    if total > capacity_left:
        factor = capacity_left / total if total else 0.0
        remaining = {t: v * factor for t, v in remaining.items()}

    excluded = {t.ref for t in existing if t.ref}
    plan = WeeklyPlan(week_start=week_start, phase=phase, hours_budget=s.weekly_hours)
    drafts = []
    if "coding" in remaining:
        focus, coding = coding_drafts(snap, remaining["coding"], excluded, phase,
                                      include_practice=PRACTICE_REF not in excluded)
        plan.focus += focus
        drafts += coding
    for track in TRACK_IDS:
        if track == "coding" or track not in remaining:
            continue
        focus_topic, quant = quant_drafts(snap, track, remaining[track], excluded)
        if focus_topic:
            plan.focus.append(focus_topic)
        drafts += quant
    plan.tasks = schedule(drafts, dates, daily, kept)
    return plan


def next_picks(snap: Snapshot, n: int = 3) -> list[Pick]:
    lists = []
    for st in rank_coding_topics(snap)[:2]:
        queues = candidate_queues(snap, st.topic, set())
        mix = effective_mix(difficulty_mix(st.solved), {d for d, q in queues.items() if q})
        order = sorted(mix, key=lambda d: (-mix[d], DIFFICULTIES.index(d)))
        lists.append((st, [p for d in order for p in queues[d]]))
    picks: list[Pick] = []
    seen: set[str] = set()
    while len(picks) < n and any(items for _, items in lists):
        for st, items in lists:
            while items and items[0].slug in seen:
                items.pop(0)
            if items and len(picks) < n:
                p = items.pop(0)
                seen.add(p.slug)
                picks.append(Pick(slug=p.slug, title=p.title, difficulty=p.difficulty,
                                  topic_id=st.topic.id, reason=st.reason))
    return picks
```

Replace `server/app/planner/__init__.py`:
```python
"""Pure, deterministic weekly planner. No DB, network, or clock access."""
from .coding import PRACTICE_REF
from .generate import generate_plan, next_picks
from .phase import phase_for
from .types import (DIFFICULTIES, EST_MINUTES, Draft, ExistingTask, FocusTopic, Pick,
                    PlannedTask, PlannerSettings, ProblemInfo, Snapshot, SolveInfo, WeeklyPlan)

__all__ = [
    "DIFFICULTIES", "EST_MINUTES", "PRACTICE_REF", "Draft", "ExistingTask", "FocusTopic", "Pick",
    "PlannedTask", "PlannerSettings", "ProblemInfo", "Snapshot", "SolveInfo", "WeeklyPlan",
    "generate_plan", "next_picks", "phase_for",
]
```

- [ ] **Step 5: Run tests and the purity check**

Run: `pytest -q && ruff check . && ! grep -rnE "sqlmodel|sqlalchemy|httpx|date\.today|datetime\.now" app/planner`
Expected: all pass; the grep prints nothing.

- [ ] **Step 6: Commit**

```bash
git add server/app/planner server/tests/test_planner_schedule.py server/tests/test_planner_generate.py
git commit -m "feat(planner): schedule tasks across study days and assemble weekly plans

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
