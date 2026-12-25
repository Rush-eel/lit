from datetime import date, datetime, timedelta

from sqlmodel import select

from app.leetcode import CatalogProblem, LeetCodeError, Profile, RecentAc
from app.models import ActivityDay, AppSettings, Problem, Solve, Task, TopicStat
from app.sync import catalog_is_stale, import_solves, parse_slug, run_sync

NOW = datetime(2026, 12, 21, 12, 0)


def cp(slug, diff="Easy", tags=("array",)):
    return CatalogProblem(slug=slug, frontend_id="1", title=slug.title(), difficulty=diff,
                          paid_only=False, ac_rate=50.0, tags=list(tags))


class FakeClient:
    def __init__(self, recent=None, fail=False):
        self.fail = fail
        self.catalog_calls = 0
        self.recent = recent if recent is not None else [
            RecentAc(slug="two-sum", timestamp=datetime(2026, 12, 21, 2, 0)),
            RecentAc(slug="coin-change", timestamp=datetime(2026, 12, 20, 2, 0)),
        ]

    def get_profile(self, username):
        if self.fail:
            raise LeetCodeError("boom")
        return Profile(username=username, solved={"All": 2}, tag_solved={"array": 7},
                       streak=1, total_active_days=2,
                       calendar={date(2026, 12, 20): 3, date(2026, 12, 21): 1},
                       recent=self.recent)

    def get_catalog(self):
        self.catalog_calls += 1
        return [cp("two-sum"), cp("house-robber", "Medium", ("dynamic-programming",))]

    def get_question(self, slug):
        return cp(slug, "Medium", ("dynamic-programming",)) if slug == "coin-change" else None


def setup_settings(session, username="me"):
    session.add(AppSettings(leetcode_username=username))
    session.commit()


def test_sync_writes_everything(session):
    setup_settings(session)
    run = run_sync(session, FakeClient(), NOW)
    assert run.status == "ok" and run.finished_at is not None
    assert {s.slug for s in session.exec(select(Solve))} == {"two-sum", "coin-change"}
    stat = session.exec(select(TopicStat)).one()
    assert (stat.date, stat.tag_slug, stat.solved) == (date(2026, 12, 21), "array", 7)
    assert session.get(ActivityDay, date(2026, 12, 20)).submissions == 3
    assert session.get(Problem, "house-robber") is not None
    assert session.get(Problem, "coin-change").difficulty == "Medium"  # fetched singly
    assert run.stats == {"solves_added": 2, "tasks_completed": 0, "catalog_refreshed": True,
                         "problems_added": 1, "solved": {"All": 2}}


def test_sync_is_idempotent(session):
    setup_settings(session)
    client = FakeClient()
    run_sync(session, client, NOW)
    second = run_sync(session, client, NOW)
    assert second.stats["solves_added"] == 0
    assert client.catalog_calls == 1  # catalog fresh -> not refetched
    assert len(session.exec(select(TopicStat)).all()) == 1


def test_solve_keeps_earliest_and_latest(session):
    setup_settings(session)
    session.add(Solve(slug="two-sum", first_solved_at=datetime(2026, 1, 1),
                      last_solved_at=datetime(2026, 1, 1), source="manual"))
    session.commit()
    run_sync(session, FakeClient(), NOW)
    s = session.get(Solve, "two-sum")
    assert s.first_solved_at == datetime(2026, 1, 1)
    assert s.last_solved_at == datetime(2026, 12, 21, 2, 0)


def test_auto_completes_matching_tasks(session):
    setup_settings(session)
    before = Task(date=date(2026, 12, 21), title="Two Sum", kind="lc_problem", ref="two-sum",
                  created_at=datetime(2026, 12, 20))
    after = Task(date=date(2026, 12, 22), title="Coin Change", kind="lc_problem",
                 ref="coin-change", created_at=datetime(2026, 12, 21))  # AC was earlier
    session.add_all([before, after])
    session.commit()
    run = run_sync(session, FakeClient(), NOW)
    session.refresh(before)
    session.refresh(after)
    assert before.status == "done" and before.completed_at == datetime(2026, 12, 21, 2, 0)
    assert after.status == "todo"
    assert run.stats["tasks_completed"] == 1


def test_error_recorded_and_no_partial_writes(session):
    setup_settings(session)
    run = run_sync(session, FakeClient(fail=True), NOW)
    assert run.status == "error" and "boom" in run.error
    assert session.exec(select(Solve)).all() == []


def test_missing_username_is_error(session):
    session.add(AppSettings())
    session.commit()
    run = run_sync(session, FakeClient(), NOW)
    assert run.status == "error" and "username" in run.error


def test_catalog_staleness(session):
    assert catalog_is_stale(session, NOW)
    session.add(Problem(slug="a", title="A", difficulty="Easy", updated_at=NOW - timedelta(days=8)))
    session.commit()
    assert catalog_is_stale(session, NOW)
    session.get(Problem, "a").updated_at = NOW - timedelta(days=1)
    session.commit()
    assert not catalog_is_stale(session, NOW)


def test_parse_slug():
    assert parse_slug("https://leetcode.com/problems/two-sum/description/") == "two-sum"
    assert parse_slug("  Two-Sum ") == "two-sum"
    assert parse_slug("") is None
    assert parse_slug("not a slug!") is None


def test_import_solves(session):
    session.add(Problem(slug="two-sum", title="Two Sum", difficulty="Easy"))
    session.commit()
    imported, unknown = import_solves(
        session, FakeClient(),
        ["two-sum", "https://leetcode.com/problems/coin-change/", "made-up-problem", ""], NOW)
    assert imported == ["two-sum", "coin-change"]
    assert unknown == ["made-up-problem"]
    assert session.get(Solve, "coin-change").source == "manual"
    assert session.get(Problem, "coin-change") is not None


def test_repeat_sync_does_not_query_per_row(session, engine):
    from sqlalchemy import event

    class Big(FakeClient):
        def get_catalog(self):
            return [cp(f"p-{i}") for i in range(500)] + [cp("two-sum"), cp("coin-change")]

    session.add(AppSettings(id=1, leetcode_username="me"))
    session.commit()
    run_sync(session, Big(), NOW)
    statements = []
    event.listen(engine, "before_cursor_execute", lambda *a: statements.append(a[2]))
    run = run_sync(session, Big(), NOW + timedelta(days=8))
    assert run.status == "ok" and run.stats["catalog_refreshed"]
    assert len(statements) < 40


def test_unexpected_error_is_recorded(session):
    class Broken(FakeClient):
        def get_profile(self, username):
            raise RuntimeError("surprise")

    session.add(AppSettings(id=1, leetcode_username="me"))
    session.commit()
    run = run_sync(session, Broken(), NOW)
    assert run.status == "error" and "surprise" in run.error and run.finished_at is not None
