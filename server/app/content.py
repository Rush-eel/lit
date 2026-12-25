from dataclasses import dataclass
from functools import cached_property, lru_cache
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


SESSION_MINUTES = 60
MAX_UNSPLIT_MINUTES = 75


def session_refs(resource: Resource) -> list[str]:
    """Task refs that together cover a resource: its id, or "id#1/3", "id#2/3"... when it's long."""
    if resource.repeat or resource.est_minutes <= MAX_UNSPLIT_MINUTES:
        return [resource.id]
    n = -(-resource.est_minutes // SESSION_MINUTES)
    return [f"{resource.id}#{i}/{n}" for i in range(1, n + 1)]


def split_ref(ref: str) -> tuple[str, int, int]:
    """(resource id, part, number of parts) of a task ref."""
    rid, _, part = ref.partition("#")
    i, _, n = part.partition("/")
    return (rid, int(i), int(n)) if part else (rid, 1, 1)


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


@lru_cache
def get_content() -> Content:
    return load_content(CONTENT_DIR)
