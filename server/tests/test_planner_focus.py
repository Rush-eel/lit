from dataclasses import replace

from app.planner.focus import (
    last_practiced,
    missing_prereqs,
    quant_topic_queue,
    rank_coding_topics,
    solved_in_topic,
    topic_done,
)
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


def test_undated_solves_are_not_called_unpracticed():
    ranked = rank_coding_topics(make_snapshot(tag_solved={"array": 3}))
    assert ranked[0].reason.endswith("3/10 target solved · contest weight 3/5 · not practiced recently")
