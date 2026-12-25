from datetime import date, datetime, timedelta

import pytest
from sqlmodel import select

from app.content import get_content
from app.leetcode import RecentAc
from app.models import Attempt, Plan, Solve, Task
from app.planner.coding import coding_drafts
from app.planner.reviews import next_review
from app.planner.schedule import schedule
from app.services.plans import get_or_create_plan, regenerate_plan
from app.services.snapshot import build_snapshot
from tests.factories import MON, WED, seed_problems, seed_settings
from tests.planner_factory import TODAY, make_snapshot, solve

NOW = datetime(2026, 12, 23, 15, 0)
NEXT = MON + timedelta(days=7)
DAY = timedelta(days=1)


@pytest.fixture
def ready(session):
    seed_settings(session)
    seed_problems(session)
    return session


def empty_plan(session, monday):
    p = Plan(week_start=monday, phase="phase1", hours_budget=6, focus=[], generated_at=NOW)
    session.add(p)
    session.commit()
    return p.id


def open_reviews(session, slug="two-sum"):
    session.expire_all()
    return session.exec(select(Task).where(Task.ref == slug, Task.status == "todo")).all()


def write(client, slug="two-sum", **body):
    return client.post(f"/api/journal/{slug}",
                       json={"date": str(WED), "outcome": "solved", **body})


def test_reviews_come_back_sooner_the_harder_it_was():
    def due(*outcomes):
        return (next_review([(WED - DAY, o) for o in outcomes[:-1]] + [(WED, outcomes[-1])]) - WED).days

    assert [due("stuck"), due("hint"), due("solved")] == [2, 5, 7]
    assert due("solved", "solved") == 21
    assert due("solved", "solved", "solved", "solved", "solved") == 90
    assert due("solved", "solved", "stuck", "solved") == 7  # starts over after getting stuck


def test_write_read_change_and_erase(auth_client, ready):
    r = write(auth_client, outcome="hint", tries=3, minutes=40, struggle="off by one",
              improve="draw it", idea="hash the complement")
    assert r.status_code == 201
    body = auth_client.get("/api/journal").json()
    p = body["problems"][0]
    assert (p["title"], p["difficulty"], p["next_review"]) == ("Two Sum", "Easy", "2026-12-28")
    assert p["topic"] == get_content().topics["cp-arrays-hashing"].name
    a = p["attempts"][0]
    assert (a["tries"], a["minutes"], a["struggle"]) == (3, 40, "off by one")

    entry = {k: a[k] for k in ("date", "tries", "minutes", "struggle", "improve", "idea")}
    url = f"/api/journal/entries/{a['id']}"
    assert auth_client.put(url, json={**entry, "outcome": "stuck"}).status_code == 200
    assert auth_client.get("/api/journal").json()["problems"][0]["next_review"] == "2026-12-25"
    assert auth_client.delete(url).status_code == 204
    assert auth_client.get("/api/journal").json()["problems"] == []
    assert auth_client.delete(url).status_code == 404


def test_rejects_bad_entries(auth_client, ready):
    assert write(auth_client, slug="nope").status_code == 404
    assert write(auth_client, date=str(WED + DAY)).status_code == 422
    assert write(auth_client, outcome="meh").status_code == 422
    assert write(auth_client, tries=0).status_code == 422
    assert ready.exec(select(Attempt)).all() == []


def test_needs_login(client):
    assert client.get("/api/journal").status_code == 401
    assert client.get("/api/problems?q=a").status_code == 401


def test_finds_problems_by_title_or_link(auth_client, ready):
    def slugs(q):
        return [p["slug"] for p in auth_client.get("/api/problems", params={"q": q}).json()]

    assert slugs("ANAGRAM") == ["valid-anagram", "group-anagrams"]
    assert slugs("https://leetcode.com/problems/two-sum/description/") == ["two-sum"]
    assert slugs("100%") == []


def test_writing_finishes_todays_task_and_plans_the_review(auth_client, ready):
    this, nxt = empty_plan(ready, MON), empty_plan(ready, NEXT)
    t = Task(plan_id=this, date=WED, title="Two Sum (Easy)", kind="lc_problem", ref="two-sum")
    ready.add(t)
    # The due day is full, so the review takes the lighter day after it.
    ready.add(Task(plan_id=nxt, date=NEXT + 2 * DAY, title="x", kind="reading", est_minutes=60))
    ready.commit()
    write(auth_client)
    ready.refresh(t)
    assert t.status == "done"
    review, = open_reviews(ready)
    assert (review.title, review.date, review.plan_id) == ("Review: Two Sum (Easy)", NEXT + 3 * DAY, nxt)
    write(auth_client, outcome="stuck")  # a second sitting that day brings it forward
    review, = open_reviews(ready)
    assert (review.date, review.plan_id) == (WED + 2 * DAY, this)


def test_ticking_a_review_plans_the_next_and_unticking_takes_it_back(auth_client, ready):
    this = empty_plan(ready, MON)
    empty_plan(ready, NEXT)
    ready.add(Attempt(slug="two-sum", date=MON - DAY, outcome="stuck"))
    t = Task(plan_id=this, date=WED, title="Review: Two Sum (Easy)", kind="lc_problem", ref="two-sum")
    ready.add(t)
    ready.commit()
    tid = t.id
    auth_client.patch(f"/api/tasks/{tid}", json={"status": "done"})
    review, = open_reviews(ready)
    assert review.date == NEXT + 2 * DAY and review.id != tid
    auth_client.patch(f"/api/tasks/{tid}", json={"status": "todo"})
    assert [r.id for r in open_reviews(ready)] == [tid]


def test_skipped_reviews_come_back_in_a_week_planned_ahead(auth_client, ready):
    this = empty_plan(ready, MON)
    empty_plan(ready, NEXT)
    ready.add(Attempt(slug="two-sum", date=MON, outcome="stuck"))
    ready.add(Task(plan_id=this, date=WED, title="Review: Two Sum (Easy)", kind="lc_problem",
                   ref="two-sum", status="skipped"))
    ready.commit()
    get_or_create_plan(ready, get_content(), NEXT, NEXT, NOW + timedelta(days=5))
    review, = open_reviews(ready)
    assert review.date == NEXT


def test_generated_weeks_include_what_is_due_and_nothing_twice(ready):
    ready.add(Attempt(slug="two-sum", date=WED, outcome="stuck"))
    ready.add(Attempt(slug="valid-anagram", date=WED, outcome="solved"))
    ready.commit()
    plan = get_or_create_plan(ready, get_content(), MON, WED, NOW)
    review, = open_reviews(ready)
    assert review.title == "Review: Two Sum (Easy)" and review.date >= WED + 2 * DAY
    assert open_reviews(ready, "valid-anagram") == []  # due next week, and no longer a new problem
    regenerate_plan(ready, get_content(), MON, WED, NOW)
    assert len(open_reviews(ready)) == 1
    get_or_create_plan(ready, get_content(), NEXT, WED, NOW)
    anagram, = open_reviews(ready, "valid-anagram")
    assert anagram.date >= date(2026, 12, 30) and len(open_reviews(ready)) == 1
    assert plan is not None


def test_solving_again_the_same_day_leaves_the_next_review(auth_client, ready, fake_lc):
    empty_plan(ready, MON)
    empty_plan(ready, NEXT)
    write(auth_client)
    fake_lc.recent = [RecentAc(slug="two-sum", timestamp=NOW + timedelta(hours=1))]
    auth_client.post("/api/sync")
    assert len(open_reviews(ready)) == 1


def test_getting_stuck_is_not_a_solve(auth_client, ready):
    this = empty_plan(ready, MON)
    ready.add(Task(plan_id=this, date=WED, title="Two Sum (Easy)", kind="lc_problem", ref="two-sum"))
    ready.commit()
    write(auth_client, outcome="stuck")
    assert auth_client.get(f"/api/recap/{MON}").json()["problems"] == []


def test_suggests_solved_problems_without_an_entry(auth_client, ready):
    for slug, day in (("two-sum", 20), ("valid-anagram", 22), ("group-anagrams", 21)):
        at = datetime(2026, 12, day, 12)
        ready.add(Solve(slug=slug, first_solved_at=at, last_solved_at=at))
    ready.commit()
    write(auth_client, slug="group-anagrams")
    assert [u["slug"] for u in auth_client.get("/api/journal").json()["unwritten"]] == \
        ["valid-anagram", "two-sum"]


def test_ticked_reviews_of_old_solves_do_not_repeat(ready):
    old = datetime(2026, 9, 1)
    ready.add(Solve(slug="two-sum", first_solved_at=old, last_solved_at=old))
    ready.add(Task(date=MON - DAY, title="Review: Two Sum (Easy)", kind="lc_problem", ref="two-sum",
                   status="done", completed_at=datetime(2026, 12, 20, 12)))
    ready.commit()
    snap = build_snapshot(ready, get_content(), WED)
    assert snap.solves["two-sum"].last_solved_at == datetime(2026, 12, 20, 12)


def test_reviews_leave_most_of_the_time_for_new_problems():
    due = {f"am{i}": TODAY for i in range(1, 5)} | {f"a{i}": TODAY for i in range(1, 7)}
    snap = make_snapshot(reviews=due, solves={"d1": solve("d1", 40)})
    _, drafts = coding_drafts(snap, 200, set(), "phase2", include_practice=False)
    reviews = [d for d in drafts if d.title.startswith("Review: ")]
    assert 1 < len(reviews) and sum(d.est_minutes for d in reviews) <= 80
    assert any(not d.title.startswith("Review: ") for d in drafts)
    assert "d1" not in {d.ref for d in reviews}  # nothing extra on top


def test_reviews_wait_until_they_are_due():
    due = TODAY + 3 * DAY
    _, drafts = coding_drafts(make_snapshot(reviews={"a1": due}), 200, set(), "phase2", False)
    tasks = schedule(drafts, [TODAY + i * DAY for i in range(5)], 120, [])
    assert next(t.date for t in tasks if t.ref == "a1") >= due


@pytest.mark.parametrize("later", [timedelta(0), 7 * DAY])
def test_the_solve_that_set_a_review_never_finishes_it(auth_client, ready, fake_lc, clock, later):
    empty_plan(ready, MON)
    empty_plan(ready, NEXT)
    write(auth_client)
    fake_lc.recent = [RecentAc(slug="two-sum", timestamp=NOW + timedelta(hours=1))]
    clock(NOW + timedelta(hours=2) + later)
    auth_client.post("/api/sync")
    review, = open_reviews(ready)
    assert review.date == WED + 7 * DAY


def test_solving_on_the_reviews_day_finishes_it(auth_client, ready, fake_lc, clock):
    empty_plan(ready, MON)
    empty_plan(ready, NEXT)
    write(auth_client)
    fake_lc.recent = [RecentAc(slug="two-sum", timestamp=NOW + 7 * DAY)]
    clock(NOW + 7 * DAY + timedelta(hours=1))
    auth_client.post("/api/sync")
    assert open_reviews(ready) == []


def test_moving_an_entry_back_a_day_is_not_an_extra_solve(auth_client, ready):
    this = empty_plan(ready, MON)
    ready.add(Task(plan_id=this, date=WED, title="Two Sum (Easy)", kind="lc_problem", ref="two-sum"))
    ready.commit()
    entry = write(auth_client, outcome="stuck").json()["id"]
    auth_client.put(f"/api/journal/entries/{entry}", json={"date": str(WED - DAY), "outcome": "stuck"})
    p, = auth_client.get("/api/journal").json()["problems"]
    assert p["next_review"] == str(WED + DAY)


@pytest.mark.parametrize("with_entry", [False, True])
def test_getting_it_after_being_stuck_counts_on_the_day_you_did(auth_client, ready, clock, with_entry):
    this = empty_plan(ready, MON)
    empty_plan(ready, NEXT)
    ready.add(Task(plan_id=this, date=WED, title="Two Sum (Easy)", kind="lc_problem", ref="two-sum"))
    ready.commit()
    write(auth_client, outcome="stuck")
    review, = open_reviews(ready)
    clock(NOW + 7 * DAY)
    if with_entry:
        write(auth_client, date=str(WED + 7 * DAY))
    else:
        auth_client.patch(f"/api/tasks/{review.id}", json={"status": "done"})
    assert auth_client.get(f"/api/recap/{MON}").json()["problems"] == []
    assert [p["slug"] for p in auth_client.get(f"/api/recap/{NEXT}").json()["problems"]] == ["two-sum"]


def test_a_solve_past_midnight_written_up_as_the_day_before_counts_once(auth_client, ready, fake_lc):
    fake_lc.recent = [RecentAc(slug="two-sum", timestamp=NOW - timedelta(hours=1))]
    auth_client.post("/api/sync")
    write(auth_client, date=str(WED - DAY))
    p, = auth_client.get("/api/journal").json()["problems"]
    assert p["next_review"] == str(WED + 6 * DAY)
