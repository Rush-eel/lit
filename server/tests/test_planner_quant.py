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
    assert refs(quant_drafts(snap, "probability", 100, set())[1]) == ["r2#1/2", "r2#2/2"]
    assert refs(quant_drafts(make_snapshot(), "probability", 100, {"r1"})[1]) == ["r2#1/2", "r2#2/2"]


def test_repeat_resources_always_eligible():
    snap = make_snapshot(resources_done=frozenset({"rm1"}))
    focus, drafts = quant_drafts(snap, "mental_math", 30, set())
    assert focus.reason == "Drills: weekly drill" and refs(drafts) == ["rm1"]


def test_empty_queue():
    assert quant_drafts(make_snapshot(), "stats_linalg_ml", 100, set()) == (None, [])
