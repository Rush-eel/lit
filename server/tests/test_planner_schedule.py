from datetime import date

from app.planner.coding import practice_draft
from app.planner.schedule import schedule, study_dates
from app.planner.types import Draft, ExistingTask

MON = date(2026, 12, 21)
WEEK = [date(2026, 12, d) for d in range(21, 26)]  # Mon-Fri


def d(track, minutes, ref):
    return Draft(title=ref, kind="reading", ref=ref, track=track, est_minutes=minutes)


def test_study_dates():
    assert study_dates(MON, (1, 3, 5), MON) == [date(2026, 12, 21), date(2026, 12, 23),
                                                date(2026, 12, 25)]
    assert study_dates(MON, (1, 3, 5), date(2026, 12, 22)) == [date(2026, 12, 23),
                                                               date(2026, 12, 25)]


def test_tracks_interleaved_and_capacity_respected():
    drafts = [d("coding", 40, f"c{i}") for i in range(4)] + [d("probability", 60, "p0"),
                                                              d("probability", 60, "p1")]
    tasks = schedule(drafts, WEEK, 120, [])
    monday = [t for t in tasks if t.date == MON]
    assert {t.track for t in monday} == {"coding", "probability"}
    for day in WEEK:
        assert sum(t.est_minutes for t in tasks if t.date == day) <= 120
    assert len(tasks) == 6


def test_practice_on_last_date():
    tasks = schedule([practice_draft(), d("coding", 40, "c")], WEEK, 120, [])
    assert next(t for t in tasks if t.ref == "timed-set").date == WEEK[-1]


def test_overflow_goes_to_emptiest_day():
    tasks = schedule([d("coding", 100, "a"), d("coding", 200, "big")], WEEK[:2], 120, [])
    assert next(t for t in tasks if t.ref == "big").date == WEEK[1]


def test_kept_tasks_use_capacity_but_custom_do_not():
    kept = [ExistingTask(MON, "lc_problem", "x", "coding", 120, "done", False),
            ExistingTask(WEEK[1], "custom", None, None, 120, "todo", True)]
    tasks = schedule([d("coding", 40, "c")], WEEK, 120, kept)
    assert tasks[0].date == WEEK[1]


def test_no_dates():
    assert schedule([d("coding", 40, "c")], [], 120, []) == []
