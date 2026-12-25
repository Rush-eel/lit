from app.planner.coding import (
    PRACTICE_REF,
    candidate_queues,
    coding_drafts,
    difficulty_mix,
    effective_mix,
    pick_problems,
)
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


def test_short_week_drops_timed_set_so_problems_fit():
    _, drafts = coding_drafts(make_snapshot(), 115, set(), "phase1", include_practice=True)
    assert PRACTICE_REF not in {d.ref for d in drafts}
    assert any(d.kind == "lc_problem" for d in drafts)


def test_tiny_budget_goes_to_one_topic():
    snap = make_snapshot(tag_solved={"array": 4})
    focus, drafts = coding_drafts(snap, 30, set(), "phase2", include_practice=False)
    assert len(focus) == 1 and len(drafts) == 1
