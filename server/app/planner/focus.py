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


def _recency(days: int | None, solved: int) -> str:
    if days is None:  # LeetCode only dates the ~20 latest solves
        return "not practiced recently" if solved else "not practiced yet"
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
                  f"contest weight {topic.importance}/5 · {_recency(days, solved)}")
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
