from datetime import date

import pytest

from app.planner.phase import phase_for, track_budgets
from app.planner.types import PlannerSettings
from tests.planner_factory import make_content

S = PlannerSettings(weekly_hours=10, study_days=(1, 2, 3, 4, 5),
                    contest_date=date(2027, 3, 1), phase2_start_date=date(2027, 3, 2))


@pytest.mark.parametrize("week,expected", [
    (date(2027, 2, 8), "phase1"),
    (date(2027, 2, 15), "contest_final"),   # contest - 14 days
    (date(2027, 3, 1), "contest_final"),    # contest week, before phase 2 start
    (date(2027, 3, 8), "phase2"),
])
def test_phase_boundaries(week, expected):
    assert phase_for(S, week) == expected


def test_no_dates_is_phase1():
    assert phase_for(PlannerSettings(weekly_hours=5, study_days=(1,)), date(2030, 1, 7)) == "phase1"


def test_phase2_without_contest():
    s = PlannerSettings(weekly_hours=5, study_days=(1,), phase2_start_date=date(2027, 1, 4))
    assert phase_for(s, date(2027, 1, 4)) == "phase2"
    assert phase_for(s, date(2026, 12, 28)) == "phase1"


def test_budgets_follow_mix():
    assert track_budgets(make_content(), "phase1", 600) == {
        "coding": 450, "probability": 90, "brainteasers": 60}


def test_inactive_tracks_redistributed_proportionally():
    b = track_budgets(make_content(), "phase1", 600, active={"coding", "probability"})
    assert b == {"coding": 500, "probability": 100}


def test_no_active_tracks():
    assert track_budgets(make_content(), "phase1", 600, active=set()) == {}
