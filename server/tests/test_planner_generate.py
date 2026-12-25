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
