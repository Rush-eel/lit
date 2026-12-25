# Task 3: Content Loader + Validation

**Files:**
- Create: `server/app/content.py`
- Test: `server/tests/test_content.py`

**Interfaces:**
- Produces (import from `app.content`):
  - `TRACK_IDS: tuple[str, ...]`, `PHASES: tuple[str, ...]`, `CONTENT_DIR: Path`
  - `class ContentError(ValueError)` — `.errors: list[str]`
  - `@dataclass(frozen=True) Track(id, name, color)`
  - `@dataclass(frozen=True) Resource(id, topic, type, title, ref, url: str | None, est_minutes: int, repeat: bool)`
  - `@dataclass(frozen=True) Topic(id, track, name, order: int, prereqs: tuple[str,...], est_hours: float, lc_tags: tuple[str,...], importance: int, target_solved: int, problems: tuple[str,...], resources: tuple[Resource,...])`
  - `@dataclass(frozen=True) Content(tracks: dict[str, Track], topics: dict[str, Topic], phase_mix: dict[str, dict[str, int]])` with methods `topics_for(track) -> list[Topic]` (sorted by `order`), `resource(resource_id) -> Resource | None`
  - `load_content(directory: Path = CONTENT_DIR) -> Content` (raises `ContentError`)
  - `validate_content(content: Content) -> list[str]`

**YAML layout** (in `directory`):
- `tracks.yaml`: `tracks: [{id, name, color}]`
- `phases.yaml`: `phase_mix: {phase1: {track: pct}, contest_final: {...}, phase2: {...}}`
- `topics/*.yaml`: `track: <id>` and `topics: [...]`. Each topic has `id, name, order, prereqs, est_hours`, optional `lc_tags, importance, target_solved, problems` (coding), optional `resources: [{id, type, title, ref, url?, est_minutes, repeat?}]`.

- [ ] **Step 1: Write the failing tests**

`server/tests/test_content.py`:
```python
from pathlib import Path
from textwrap import dedent

import pytest

from app.content import ContentError, load_content

TRACKS = dedent("""
    tracks:
      - {id: coding, name: Coding, color: "#6366f1"}
      - {id: probability, name: Probability, color: "#f59e0b"}
      - {id: stats_linalg_ml, name: Stats, color: "#10b981"}
      - {id: brainteasers, name: Brainteasers, color: "#ec4899"}
      - {id: mental_math, name: Mental math, color: "#06b6d4"}
""")
PHASES = dedent("""
    phase_mix:
      phase1: {coding: 75, probability: 15, brainteasers: 10}
      contest_final: {coding: 90, probability: 10}
      phase2: {coding: 25, probability: 35, stats_linalg_ml: 25, brainteasers: 10, mental_math: 5}
""")
CODING = dedent("""
    track: coding
    topics:
      - id: cp-arrays
        name: Arrays
        order: 1
        prereqs: []
        est_hours: 4
        lc_tags: [array]
        importance: 3
        target_solved: 10
        problems: [two-sum]
      - id: cp-dp
        name: DP
        order: 2
        prereqs: [cp-arrays]
        est_hours: 8
        lc_tags: [dynamic-programming]
        importance: 5
        target_solved: 20
""")
PROB = dedent("""
    track: probability
    topics:
      - id: prob-counting
        name: Counting
        order: 1
        prereqs: []
        est_hours: 3
        resources:
          - {id: r1, type: book, title: "Ch 1", ref: "B&H ch. 1", est_minutes: 120}
          - {id: r2, type: practice, title: "Drill", ref: "daily", est_minutes: 15, repeat: true}
""")


def write(tmp: Path, **overrides: str) -> Path:
    files = {"tracks.yaml": TRACKS, "phases.yaml": PHASES,
             "topics/coding.yaml": CODING, "topics/probability.yaml": PROB}
    files.update({k.replace("__", "/").replace("_yaml", ".yaml"): v for k, v in overrides.items()})
    for name, text in files.items():
        p = tmp / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)
    return tmp


def test_loads_valid_content(tmp_path):
    c = load_content(write(tmp_path))
    assert list(c.tracks) == ["coding", "probability", "stats_linalg_ml", "brainteasers",
                              "mental_math"]
    assert [t.id for t in c.topics_for("coding")] == ["cp-arrays", "cp-dp"]
    dp = c.topics["cp-dp"]
    assert dp.prereqs == ("cp-arrays",) and dp.lc_tags == ("dynamic-programming",)
    assert c.topics["cp-arrays"].problems == ("two-sum",)
    r2 = c.resource("r2")
    assert r2.repeat is True and r2.topic == "prob-counting" and r2.url is None
    assert c.resource("nope") is None
    assert c.phase_mix["phase1"]["coding"] == 75


def errors_for(tmp_path, **overrides) -> str:
    with pytest.raises(ContentError) as exc:
        load_content(write(tmp_path, **overrides))
    return "\n".join(exc.value.errors)


def test_unknown_prereq(tmp_path):
    bad = CODING.replace("prereqs: [cp-arrays]", "prereqs: [cp-missing]")
    assert "unknown prereq 'cp-missing'" in errors_for(tmp_path, topics__coding_yaml=bad)


def test_prereq_cycle(tmp_path):
    bad = CODING.replace("prereqs: []", "prereqs: [cp-dp]", 1)
    assert "prereq cycle" in errors_for(tmp_path, topics__coding_yaml=bad)


def test_mix_must_sum_to_100(tmp_path):
    bad = PHASES.replace("coding: 90", "coding: 80")
    assert "contest_final mix sums to 90" in errors_for(tmp_path, phases_yaml=bad)


def test_resource_minutes_positive(tmp_path):
    bad = PROB.replace("est_minutes: 120", "est_minutes: 0")
    assert "resource 'r1': est_minutes must be > 0" in errors_for(
        tmp_path, topics__probability_yaml=bad)


def test_coding_topic_needs_tags_and_target(tmp_path):
    bad = CODING.replace("lc_tags: [dynamic-programming]", "lc_tags: []")
    assert "coding topic 'cp-dp' needs lc_tags" in errors_for(tmp_path, topics__coding_yaml=bad)


def test_duplicate_resource_id(tmp_path):
    bad = PROB.replace("id: r2", "id: r1")
    assert "duplicate resource id 'r1'" in errors_for(tmp_path, topics__probability_yaml=bad)
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_content.py`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.content'`.

- [ ] **Step 3: Implement**

`server/app/content.py`:
```python
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path
from typing import Any

import yaml

CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"
TRACK_IDS = ("coding", "probability", "stats_linalg_ml", "brainteasers", "mental_math")
PHASES = ("phase1", "contest_final", "phase2")
RESOURCE_TYPES = {"book", "video", "site", "lc_list", "practice"}


class ContentError(ValueError):
    def __init__(self, errors: list[str]):
        super().__init__("invalid content:\n" + "\n".join(errors))
        self.errors = errors


@dataclass(frozen=True)
class Track:
    id: str
    name: str
    color: str


@dataclass(frozen=True)
class Resource:
    id: str
    topic: str
    type: str
    title: str
    ref: str
    url: str | None
    est_minutes: int
    repeat: bool = False


@dataclass(frozen=True)
class Topic:
    id: str
    track: str
    name: str
    order: int
    prereqs: tuple[str, ...]
    est_hours: float
    lc_tags: tuple[str, ...] = ()
    importance: int = 0
    target_solved: int = 0
    problems: tuple[str, ...] = ()
    resources: tuple[Resource, ...] = ()


@dataclass(frozen=True)
class Content:
    tracks: dict[str, Track]
    topics: dict[str, Topic]
    phase_mix: dict[str, dict[str, int]]

    def topics_for(self, track: str) -> list[Topic]:
        return sorted((t for t in self.topics.values() if t.track == track), key=lambda t: t.order)

    @cached_property
    def _resources(self) -> dict[str, Resource]:
        return {r.id: r for t in self.topics.values() for r in t.resources}

    def resource(self, resource_id: str) -> Resource | None:
        return self._resources.get(resource_id)


def _read(path: Path) -> dict[str, Any]:
    data = yaml.safe_load(path.read_text())
    return data or {}


def _parse_topic(track: str, raw: dict[str, Any]) -> Topic:
    tid = raw["id"]
    resources = tuple(
        Resource(
            id=r["id"], topic=tid, type=r["type"], title=r["title"], ref=r.get("ref", ""),
            url=r.get("url"), est_minutes=int(r["est_minutes"]), repeat=bool(r.get("repeat", False)),
        )
        for r in raw.get("resources", []) or []
    )
    return Topic(
        id=tid, track=track, name=raw["name"], order=int(raw["order"]),
        prereqs=tuple(raw.get("prereqs", []) or []), est_hours=float(raw.get("est_hours", 0)),
        lc_tags=tuple(raw.get("lc_tags", []) or []), importance=int(raw.get("importance", 0)),
        target_solved=int(raw.get("target_solved", 0)),
        problems=tuple(raw.get("problems", []) or []), resources=resources,
    )


def load_content(directory: Path = CONTENT_DIR) -> Content:
    errors: list[str] = []
    tracks = {
        t["id"]: Track(id=t["id"], name=t["name"], color=t["color"])
        for t in _read(directory / "tracks.yaml").get("tracks", [])
    }
    phase_mix = {
        phase: {track: int(pct) for track, pct in (mix or {}).items()}
        for phase, mix in _read(directory / "phases.yaml").get("phase_mix", {}).items()
    }
    topics: dict[str, Topic] = {}
    for path in sorted((directory / "topics").glob("*.yaml")):
        data = _read(path)
        track = data.get("track", "")
        for raw in data.get("topics", []) or []:
            topic = _parse_topic(track, raw)
            if topic.id in topics:
                errors.append(f"duplicate topic id '{topic.id}'")
            topics[topic.id] = topic
    content = Content(tracks=tracks, topics=topics, phase_mix=phase_mix)
    errors += validate_content(content)
    if errors:
        raise ContentError(errors)
    return content


def _find_cycle(topics: dict[str, Topic]) -> list[str] | None:
    state: dict[str, int] = {}  # 1 = visiting, 2 = done
    stack: list[str] = []

    def visit(tid: str) -> list[str] | None:
        state[tid] = 1
        stack.append(tid)
        for p in topics[tid].prereqs:
            if p not in topics:
                continue
            if state.get(p) == 1:
                return stack[stack.index(p):] + [p]
            if p not in state and (cycle := visit(p)):
                return cycle
        stack.pop()
        state[tid] = 2
        return None

    for tid in topics:
        if tid not in state and (cycle := visit(tid)):
            return cycle
    return None


def validate_content(content: Content) -> list[str]:
    errors: list[str] = []
    for tid in content.tracks:
        if tid not in TRACK_IDS:
            errors.append(f"unknown track '{tid}' in tracks.yaml")
    for tid in TRACK_IDS:
        if tid not in content.tracks:
            errors.append(f"missing track '{tid}' in tracks.yaml")

    if set(content.phase_mix) != set(PHASES):
        errors.append(f"phase_mix must define exactly {list(PHASES)}")
    for phase, mix in content.phase_mix.items():
        for track in mix:
            if track not in TRACK_IDS:
                errors.append(f"{phase} mix has unknown track '{track}'")
        total = sum(mix.values())
        if total != 100:
            errors.append(f"{phase} mix sums to {total}, expected 100")

    seen_resources: set[str] = set()
    for t in content.topics.values():
        if t.track not in TRACK_IDS:
            errors.append(f"topic '{t.id}' has unknown track '{t.track}'")
        for p in t.prereqs:
            if p not in content.topics:
                errors.append(f"topic '{t.id}': unknown prereq '{p}'")
        if t.track == "coding":
            if not t.lc_tags:
                errors.append(f"coding topic '{t.id}' needs lc_tags")
            if t.target_solved <= 0:
                errors.append(f"coding topic '{t.id}' needs target_solved > 0")
            if not 1 <= t.importance <= 5:
                errors.append(f"coding topic '{t.id}' needs importance 1-5")
        for r in t.resources:
            if r.id in seen_resources:
                errors.append(f"duplicate resource id '{r.id}'")
            seen_resources.add(r.id)
            if r.est_minutes <= 0:
                errors.append(f"resource '{r.id}': est_minutes must be > 0")
            if r.type not in RESOURCE_TYPES:
                errors.append(f"resource '{r.id}': unknown type '{r.type}'")

    if cycle := _find_cycle(content.topics):
        errors.append("prereq cycle: " + " -> ".join(cycle))
    return errors
```

- [ ] **Step 4: Run tests**

Run: `pytest -q tests/test_content.py && ruff check .`
Expected: 7 passed.

- [ ] **Step 5: Commit**

```bash
git add server/app/content.py server/tests/test_content.py
git commit -m "feat(server): load and validate syllabus content from YAML

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
