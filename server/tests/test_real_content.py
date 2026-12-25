from app.content import TRACK_IDS, get_content


def test_real_content_loads_and_is_complete():
    c = get_content()
    assert set(c.tracks) == set(TRACK_IDS)
    for phase, mix in c.phase_mix.items():
        for track, pct in mix.items():
            if pct > 0:
                assert c.topics_for(track), f"{phase} uses {track} but it has no topics"
    for t in c.topics.values():
        if t.track == "coding":
            assert t.problems, f"{t.id} has no curated problems"
        else:
            assert t.resources, f"{t.id} has no resources"
    assert c.topics_for("coding")[0].id == "cp-arrays-hashing"
    assert c.topics_for("probability")[0].id == "prob-counting"
    assert all(r.repeat for r in c.topics["mm-drills"].resources)


def test_orders_are_unique_per_track():
    c = get_content()
    for track in TRACK_IDS:
        orders = [t.order for t in c.topics_for(track)]
        assert len(orders) == len(set(orders)), track
