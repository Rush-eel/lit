from datetime import date, timedelta

from ..content import Topic
from .focus import ScoredTopic, rank_coding_topics
from .types import DIFFICULTIES, EST_MINUTES, Draft, FocusTopic, ProblemInfo, Snapshot

PRACTICE_REF = "timed-set"
PRACTICE_MINUTES = 90
MIN_PROBLEM_MINUTES = 60  # a short week skips the timed set unless this much is left for problems
PRACTICE_TITLE = "Timed set: 3 problems in 90 min (LeetCode virtual contest)"
REVIEW_AGE_DAYS = 21
REVIEW_PREFIX = "Review: "
RECALL_PREFIX = "Recall how you solved "  # the five-minute day
REVIEW_MINUTES = {"Easy": 15, "Medium": 25, "Hard": 40}  # quicker the second time
REVIEW_SHARE = 0.4  # most of the coding time stays on new problems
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
                or p.slug in snap.reviews or p.difficulty not in queues):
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


def _problem_draft(p: ProblemInfo) -> Draft:
    return Draft(title=f"{p.title} ({p.difficulty})", kind="lc_problem", ref=p.slug,
                 track="coding", est_minutes=EST_MINUTES[p.difficulty])


def _review_draft(p: ProblemInfo, due: date | None = None) -> Draft:
    return Draft(title=f"{REVIEW_PREFIX}{p.title} ({p.difficulty})", kind="lc_problem", ref=p.slug,
                 track="coding", est_minutes=REVIEW_MINUTES[p.difficulty], not_before=due)


def due_drafts(snap: Snapshot, budget: float, excluded: set[str], week_end: date) -> list[Draft]:
    """Problems from the journal due by the end of the week, longest waiting first."""
    out: list[Draft] = []
    left = budget * REVIEW_SHARE
    for slug, due in sorted(snap.reviews.items(), key=lambda x: (x[1], x[0])):
        p = snap.problems.get(slug)
        if p is None or slug in excluded or due > week_end or p.difficulty not in REVIEW_MINUTES:
            continue
        draft = _review_draft(p, due)
        # One always fits if there is time for it at all, however small the share.
        if draft.est_minutes <= (left if out else budget):
            out.append(draft)
            left -= draft.est_minutes
    return out


def practice_draft() -> Draft:
    return Draft(title=PRACTICE_TITLE, kind="practice", ref=PRACTICE_REF, track="coding",
                 est_minutes=PRACTICE_MINUTES)


def old_drafts(snap: Snapshot, ranked: list[ScoredTopic], budget: float,
               excluded: set[str], already: int) -> list[Draft]:
    """Fills up with problems solved long ago that aren't in the journal."""
    count = (2 if budget >= 300 else 1 if budget >= 60 else 0) - already
    if count <= 0:
        return []

    def topic_index(p: ProblemInfo) -> int:
        for i, st in enumerate(ranked):
            if set(st.topic.lc_tags).intersection(p.tags):
                return i
        return len(ranked)

    old = []
    for s in snap.solves.values():
        p = snap.problems.get(s.slug)
        if (p is None or p.paid_only or s.slug in excluded or s.slug in snap.reviews
                or p.difficulty not in REVIEW_MINUTES
                or (snap.today - s.last_solved_at.date()).days <= REVIEW_AGE_DAYS):
            continue
        old.append((topic_index(p), s.last_solved_at, p))
    old.sort(key=lambda x: (x[0], x[1], x[2].slug))
    return [_review_draft(p) for _, _, p in old[:count]]


def coding_drafts(snap: Snapshot, budget: float, excluded: set[str], phase: str,
                  include_practice: bool, week_end: date | None = None) -> tuple[list[FocusTopic], list[Draft]]:
    drafts: list[Draft] = []
    excluded = set(excluded)
    remaining = budget
    if include_practice and phase in PRACTICE_PHASES \
            and remaining >= PRACTICE_MINUTES + MIN_PROBLEM_MINUTES:
        drafts.append(practice_draft())
        remaining -= PRACTICE_MINUTES

    ranked = rank_coding_topics(snap)
    reviews = due_drafts(snap, remaining, excluded, week_end or snap.today + timedelta(days=6))
    reviews += old_drafts(snap, ranked, remaining, excluded, already=len(reviews))
    drafts += reviews
    remaining -= sum(d.est_minutes for d in reviews)
    excluded |= {d.ref for d in reviews if d.ref}

    chosen = [st for st in ranked if any(candidate_queues(snap, st.topic, excluded).values())][:2]
    if remaining < 2 * EST_MINUTES["Easy"]:
        chosen = chosen[:1]  # too little time to split: one problem beats none
    focus: list[FocusTopic] = []
    per_topic = remaining / len(chosen) if chosen else 0
    for st in chosen:
        queues = candidate_queues(snap, st.topic, excluded)  # excludes earlier topic's picks
        picks = pick_problems(queues, per_topic, difficulty_mix(st.solved))
        excluded |= {p.slug for p in picks}
        focus.append(FocusTopic(track="coding", topic_id=st.topic.id, reason=st.reason))
        drafts += [_problem_draft(p) for p in picks]
    return focus, drafts
