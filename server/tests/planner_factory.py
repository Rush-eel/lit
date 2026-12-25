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
