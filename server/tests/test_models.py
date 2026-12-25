from datetime import date, datetime

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import AppSettings, Plan, Problem, SyncRun, Task, TopicStat


def test_settings_defaults(session):
    session.add(AppSettings())
    session.commit()
    s = session.get(AppSettings, 1)
    assert s.weekly_hours == 6.0
    assert s.study_days == [1, 2, 3, 4, 5, 6, 7]
    assert s.timezone == "UTC"
    assert s.leetcode_username is None


def test_problem_tags_roundtrip(session):
    session.add(Problem(slug="two-sum", title="Two Sum", difficulty="Easy", tags=["array"]))
    session.commit()
    assert session.get(Problem, "two-sum").tags == ["array"]


def test_topic_stat_unique_per_day(session):
    session.add(TopicStat(date=date(2026, 1, 1), tag_slug="array", solved=3))
    session.add(TopicStat(date=date(2026, 1, 1), tag_slug="array", solved=4))
    with pytest.raises(IntegrityError):
        session.commit()


def test_plan_and_task(session):
    plan = Plan(week_start=date(2026, 12, 21), phase="phase1", hours_budget=6, focus=[])
    session.add(plan)
    session.commit()
    task = Task(plan_id=plan.id, date=date(2026, 12, 22), title="Two Sum", kind="lc_problem",
                ref="two-sum", track="coding", est_minutes=20)
    session.add(task)
    session.commit()
    assert task.status == "todo"
    assert isinstance(task.created_at, datetime)


def test_sync_run_defaults(session):
    run = SyncRun()
    session.add(run)
    session.commit()
    assert run.status == "running" and run.stats == {}
