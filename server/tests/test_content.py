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
