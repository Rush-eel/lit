# Tasks 5–6: LeetCode Client and Sync

Verified live on 2026-12-24 against `https://leetcode.com/graphql` (no auth):
- `matchedUser(username)` → `submitStatsGlobal.acSubmissionNum[{difficulty,count}]` (difficulties `All`, `Easy`, `Medium`, `Hard`), `tagProblemCounts.{advanced,intermediate,fundamental}[{tagSlug,problemsSolved}]`, `userCalendar{streak,totalActiveDays,submissionCalendar}`. `submissionCalendar` is a **JSON string** mapping unix-seconds strings to counts.
- Unknown user → `errors[0].message == "That user does not exist."` and `data.matchedUser == null`.
- `recentAcSubmissionList(username, limit)` → `[{titleSlug, timestamp}]`, `timestamp` is a unix-seconds **string**.
- `questionList(categorySlug:"", limit, skip, filters:{})` → `{totalNum, data[{questionFrontendId,title,titleSlug,difficulty,isPaidOnly,acRate,topicTags{slug}}]}`. `limit` is capped at 100 by the server.
- `question(titleSlug)` → same fields as one `data` item, or `null`.

### Task 5: LeetCode client

**Files:**
- Create: `server/app/leetcode/__init__.py`, `server/app/leetcode/schemas.py`, `server/app/leetcode/client.py`
- Create: `server/tests/lc_fixtures.py`
- Test: `server/tests/test_leetcode_client.py`

**Interfaces:**
- Produces (import from `app.leetcode`):
  - Exceptions: `LeetCodeError(Exception)`, `LeetCodeUserNotFound(LeetCodeError)`, `LeetCodeSchemaError(LeetCodeError)`
  - `RecentAc(slug: str, timestamp: datetime)` (naive UTC)
  - `Profile(username: str, solved: dict[str,int], tag_solved: dict[str,int], streak: int, total_active_days: int, calendar: dict[date,int], recent: list[RecentAc])`
  - `CatalogProblem(slug, frontend_id, title, difficulty, paid_only: bool, ac_rate: float, tags: list[str])`
  - `LeetCodeClient(http: httpx.Client | None = None)` with `get_profile(username) -> Profile`, `get_catalog_page(skip, limit=100) -> tuple[int, list[CatalogProblem]]`, `get_catalog(workers=6) -> list[CatalogProblem]`, `get_question(slug) -> CatalogProblem | None`
- `tests/lc_fixtures.py` exports dicts `PROFILE_OK`, `USER_NOT_FOUND`, `CATALOG_PAGE`, `QUESTION_OK`, `QUESTION_NULL` and helper `mock_http(handler) -> httpx.Client`.

- [ ] **Step 1: Write fixtures and failing tests**

`server/tests/lc_fixtures.py`:
```python
import json

import httpx

# 1798156800 = 2026-12-25 00:00:00 UTC ; 1798243200 = 2026-12-26 00:00:00 UTC ; 1798250000 = 2026-12-26 01:53:20 UTC
PROFILE_OK = {
    "data": {
        "matchedUser": {
            "submitStatsGlobal": {"acSubmissionNum": [
                {"difficulty": "All", "count": 12}, {"difficulty": "Easy", "count": 8},
                {"difficulty": "Medium", "count": 4}, {"difficulty": "Hard", "count": 0},
            ]},
            "tagProblemCounts": {
                "advanced": [{"tagSlug": "dynamic-programming", "problemsSolved": 2}],
                "intermediate": [{"tagSlug": "hash-table", "problemsSolved": 5}],
                "fundamental": [{"tagSlug": "array", "problemsSolved": 10}],
            },
            "userCalendar": {
                "streak": 3, "totalActiveDays": 9,
                "submissionCalendar": json.dumps({"1798156800": 4, "1798243200": 2}),
            },
        },
        "recentAcSubmissionList": [
            {"titleSlug": "two-sum", "timestamp": "1798250000"},
            {"titleSlug": "climbing-stairs", "timestamp": "1798160000"},
            {"titleSlug": "two-sum", "timestamp": "1798160000"},
        ],
    }
}

USER_NOT_FOUND = {
    "errors": [{"message": "That user does not exist.", "path": ["matchedUser"]}],
    "data": {"matchedUser": None, "recentAcSubmissionList": []},
}


def _q(fid, title, slug, diff, tags, paid=False, ac=50.0):
    return {"questionFrontendId": fid, "title": title, "titleSlug": slug, "difficulty": diff,
            "isPaidOnly": paid, "acRate": ac, "topicTags": [{"slug": t} for t in tags]}


CATALOG_PAGE = {"data": {"questionList": {"totalNum": 3, "data": [
    _q("1", "Two Sum", "two-sum", "Easy", ["array", "hash-table"], ac=55.0),
    _q("70", "Climbing Stairs", "climbing-stairs", "Easy", ["dynamic-programming"], ac=53.0),
    _q("198", "House Robber", "house-robber", "Medium", ["dynamic-programming"], ac=51.0),
]}}}

QUESTION_OK = {"data": {"question": _q("322", "Coin Change", "coin-change", "Medium",
                                       ["dynamic-programming"])}}
QUESTION_NULL = {"data": {"question": None}}


def mock_http(handler) -> httpx.Client:
    """handler(payload: dict) -> (status, json_body)"""
    def _transport(request: httpx.Request) -> httpx.Response:
        status, body = handler(json.loads(request.content))
        return httpx.Response(status, json=body)

    return httpx.Client(base_url="https://leetcode.com", transport=httpx.MockTransport(_transport))
```

`server/tests/test_leetcode_client.py`:
```python
from datetime import date, datetime

import pytest

from app.leetcode import (LeetCodeClient, LeetCodeError, LeetCodeSchemaError,
                          LeetCodeUserNotFound)
from tests.lc_fixtures import (CATALOG_PAGE, PROFILE_OK, QUESTION_NULL, QUESTION_OK,
                               USER_NOT_FOUND, mock_http)


def client_returning(body, status=200):
    return LeetCodeClient(mock_http(lambda payload: (status, body)))


def test_profile_parsed():
    p = client_returning(PROFILE_OK).get_profile("someone")
    assert p.username == "someone"
    assert p.solved == {"All": 12, "Easy": 8, "Medium": 4, "Hard": 0}
    assert p.tag_solved == {"dynamic-programming": 2, "hash-table": 5, "array": 10}
    assert p.streak == 3 and p.total_active_days == 9
    assert p.calendar == {date(2026, 12, 25): 4, date(2026, 12, 26): 2}
    assert p.recent[0].slug == "two-sum"
    assert p.recent[0].timestamp == datetime(2026, 12, 26, 1, 53, 20)


def test_unknown_user():
    with pytest.raises(LeetCodeUserNotFound):
        client_returning(USER_NOT_FOUND).get_profile("nobody")


def test_schema_drift_raises_schema_error():
    broken = {"data": {"matchedUser": {"submitStatsGlobal": {}}, "recentAcSubmissionList": []}}
    with pytest.raises(LeetCodeSchemaError):
        client_returning(broken).get_profile("x")


def test_http_error_wrapped():
    with pytest.raises(LeetCodeError):
        client_returning({"oops": True}, status=503).get_profile("x")


def test_catalog_page_and_full_catalog():
    seen_skips = []

    def handler(payload):
        seen_skips.append(payload["variables"]["skip"])
        return 200, CATALOG_PAGE

    c = LeetCodeClient(mock_http(handler))
    total, problems = c.get_catalog_page(0)
    assert total == 3 and problems[0].slug == "two-sum"
    assert problems[0].tags == ["array", "hash-table"] and problems[2].difficulty == "Medium"
    assert len(c.get_catalog()) == 3  # total fits in first page -> no extra requests


def test_full_catalog_paginates():
    def handler(payload):
        skip = payload["variables"]["skip"]
        items = [{"questionFrontendId": str(i), "title": f"P{i}", "titleSlug": f"p-{i}",
                  "difficulty": "Easy", "isPaidOnly": False, "acRate": 1.0, "topicTags": []}
                 for i in range(skip, min(skip + 100, 250))]
        return 200, {"data": {"questionList": {"totalNum": 250, "data": items}}}

    problems = LeetCodeClient(mock_http(handler)).get_catalog()
    assert [p.slug for p in problems][:2] == ["p-0", "p-1"]
    assert len({p.slug for p in problems}) == 250


def test_get_question():
    assert client_returning(QUESTION_OK).get_question("coin-change").title == "Coin Change"
    assert client_returning(QUESTION_NULL).get_question("nope") is None
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_leetcode_client.py`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.leetcode'`.

- [ ] **Step 3: Implement schemas**

`server/app/leetcode/schemas.py`:
```python
import json
from datetime import UTC, date, datetime

from pydantic import BaseModel, Field


def _from_unix(seconds: str | int) -> datetime:
    return datetime.fromtimestamp(int(seconds), UTC).replace(tzinfo=None)


class RecentAc(BaseModel):
    slug: str
    timestamp: datetime


class Profile(BaseModel):
    username: str
    solved: dict[str, int]
    tag_solved: dict[str, int]
    streak: int
    total_active_days: int
    calendar: dict[date, int]
    recent: list[RecentAc]


class CatalogProblem(BaseModel):
    slug: str
    frontend_id: str
    title: str
    difficulty: str
    paid_only: bool
    ac_rate: float
    tags: list[str]


# ---- raw GraphQL shapes (validated, then converted) ----

class _DifficultyCount(BaseModel):
    difficulty: str
    count: int


class _SubmitStats(BaseModel):
    acSubmissionNum: list[_DifficultyCount]


class _TagCount(BaseModel):
    tagSlug: str
    problemsSolved: int


class _TagCounts(BaseModel):
    advanced: list[_TagCount] = Field(default_factory=list)
    intermediate: list[_TagCount] = Field(default_factory=list)
    fundamental: list[_TagCount] = Field(default_factory=list)


class _Calendar(BaseModel):
    streak: int
    totalActiveDays: int
    submissionCalendar: str


class _RawUser(BaseModel):
    submitStatsGlobal: _SubmitStats
    tagProblemCounts: _TagCounts
    userCalendar: _Calendar


class _RawRecent(BaseModel):
    titleSlug: str
    timestamp: str


class _RawTag(BaseModel):
    slug: str


class _RawQuestion(BaseModel):
    questionFrontendId: str
    title: str
    titleSlug: str
    difficulty: str
    isPaidOnly: bool
    acRate: float
    topicTags: list[_RawTag]

    def to_problem(self) -> CatalogProblem:
        return CatalogProblem(
            slug=self.titleSlug, frontend_id=self.questionFrontendId, title=self.title,
            difficulty=self.difficulty, paid_only=self.isPaidOnly, ac_rate=self.acRate,
            tags=[t.slug for t in self.topicTags],
        )


def build_profile(username: str, user: _RawUser, recent: list[_RawRecent]) -> Profile:
    tags = user.tagProblemCounts
    calendar: dict[date, int] = {}
    for ts, count in json.loads(user.userCalendar.submissionCalendar or "{}").items():
        calendar[_from_unix(ts).date()] = calendar.get(_from_unix(ts).date(), 0) + int(count)
    return Profile(
        username=username,
        solved={d.difficulty: d.count for d in user.submitStatsGlobal.acSubmissionNum},
        tag_solved={t.tagSlug: t.problemsSolved
                    for t in tags.advanced + tags.intermediate + tags.fundamental},
        streak=user.userCalendar.streak,
        total_active_days=user.userCalendar.totalActiveDays,
        calendar=calendar,
        recent=[RecentAc(slug=r.titleSlug, timestamp=_from_unix(r.timestamp)) for r in recent],
    )
```

- [ ] **Step 4: Implement client**

`server/app/leetcode/client.py`:
```python
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import httpx
from pydantic import ValidationError

from .schemas import (CatalogProblem, Profile, _RawQuestion, _RawRecent, _RawUser,
                      build_profile)

PAGE_SIZE = 100

PROFILE_QUERY = """
query profile($username: String!) {
  matchedUser(username: $username) {
    submitStatsGlobal { acSubmissionNum { difficulty count } }
    tagProblemCounts {
      advanced { tagSlug problemsSolved }
      intermediate { tagSlug problemsSolved }
      fundamental { tagSlug problemsSolved }
    }
    userCalendar { streak totalActiveDays submissionCalendar }
  }
  recentAcSubmissionList(username: $username, limit: 20) { titleSlug timestamp }
}
"""

QUESTION_FIELDS = (
    "questionFrontendId title titleSlug difficulty isPaidOnly acRate topicTags { slug }"
)

CATALOG_QUERY = f"""
query catalog($skip: Int, $limit: Int) {{
  questionList(categorySlug: "", limit: $limit, skip: $skip, filters: {{}}) {{
    totalNum
    data {{ {QUESTION_FIELDS} }}
  }}
}}
"""

QUESTION_QUERY = f"""
query question($slug: String!) {{
  question(titleSlug: $slug) {{ {QUESTION_FIELDS} }}
}}
"""


class LeetCodeError(Exception):
    pass


class LeetCodeUserNotFound(LeetCodeError):
    pass


class LeetCodeSchemaError(LeetCodeError):
    pass


class LeetCodeClient:
    def __init__(self, http: httpx.Client | None = None):
        self._http = http or httpx.Client(
            base_url="https://leetcode.com",
            headers={"Referer": "https://leetcode.com", "User-Agent": "lit-planner/0.1"},
            timeout=15.0,
        )

    def _post(self, query: str, variables: dict[str, Any]) -> dict[str, Any]:
        try:
            resp = self._http.post("/graphql", json={"query": query, "variables": variables})
            resp.raise_for_status()
            body = resp.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise LeetCodeError(f"LeetCode request failed: {exc}") from exc
        if not isinstance(body, dict) or "data" not in body:
            raise LeetCodeSchemaError(f"unexpected LeetCode response: {str(body)[:200]}")
        return body

    def get_profile(self, username: str) -> Profile:
        body = self._post(PROFILE_QUERY, {"username": username})
        data = body.get("data") or {}
        if data.get("matchedUser") is None:
            messages = [e.get("message", "") for e in body.get("errors", [])]
            if any("does not exist" in m for m in messages):
                raise LeetCodeUserNotFound(f"LeetCode user not found: {username}")
            raise LeetCodeError("; ".join(messages) or "LeetCode returned no user")
        try:
            user = _RawUser.model_validate(data["matchedUser"])
            recent = [_RawRecent.model_validate(r) for r in data.get("recentAcSubmissionList") or []]
        except ValidationError as exc:
            raise LeetCodeSchemaError(f"LeetCode profile format changed: {exc}") from exc
        return build_profile(username, user, recent)

    def get_catalog_page(self, skip: int, limit: int = PAGE_SIZE) -> tuple[int, list[CatalogProblem]]:
        body = self._post(CATALOG_QUERY, {"skip": skip, "limit": limit})
        try:
            ql = body["data"]["questionList"]
            items = [_RawQuestion.model_validate(q).to_problem() for q in ql["data"]]
            return int(ql["totalNum"]), items
        except (KeyError, TypeError, ValidationError) as exc:
            raise LeetCodeSchemaError(f"LeetCode catalog format changed: {exc}") from exc

    def get_catalog(self, workers: int = 6) -> list[CatalogProblem]:
        total, first = self.get_catalog_page(0)
        skips = list(range(PAGE_SIZE, total, PAGE_SIZE))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            pages = list(pool.map(lambda s: self.get_catalog_page(s)[1], skips))
        seen: dict[str, CatalogProblem] = {}
        for p in first + [p for page in pages for p in page]:
            seen.setdefault(p.slug, p)
        return list(seen.values())

    def get_question(self, slug: str) -> CatalogProblem | None:
        body = self._post(QUESTION_QUERY, {"slug": slug})
        raw = (body.get("data") or {}).get("question")
        if raw is None:
            return None
        try:
            return _RawQuestion.model_validate(raw).to_problem()
        except ValidationError as exc:
            raise LeetCodeSchemaError(f"LeetCode question format changed: {exc}") from exc
```

`server/app/leetcode/__init__.py`:
```python
from .client import (LeetCodeClient, LeetCodeError, LeetCodeSchemaError,
                     LeetCodeUserNotFound)
from .schemas import CatalogProblem, Profile, RecentAc

__all__ = [
    "CatalogProblem", "LeetCodeClient", "LeetCodeError", "LeetCodeSchemaError",
    "LeetCodeUserNotFound", "Profile", "RecentAc",
]
```

Also create empty `server/tests/__init__.py` so `from tests.lc_fixtures import ...` resolves.

- [ ] **Step 5: Run tests**

Run: `pytest -q tests/test_leetcode_client.py && ruff check .`
Expected: 7 passed.

- [ ] **Step 6: Smoke test against the real API (no username needed)**

Run: `python -c "from app.leetcode import LeetCodeClient as C; c=C(); print(c.get_question('two-sum')); print(c.get_catalog_page(0)[0])"`
Expected: a `CatalogProblem` for Two Sum and a total above 4000. If this fails with SSL errors, check that httpx (which bundles certifi) is the one in use.

- [ ] **Step 7: Commit**

```bash
git add server/app/leetcode server/tests
git commit -m "feat(server): add LeetCode GraphQL client

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Sync, catalog refresh, solve import

**Files:**
- Create: `server/app/store.py`, `server/app/sync.py`
- Test: `server/tests/test_sync.py`

**Interfaces:**
- Consumes: `LeetCodeClient` methods (Task 5), models (Task 2).
- Produces:
  - `app.store.get_settings(session) -> AppSettings` (creates row `id=1` if missing, commits)
  - `app.sync.run_sync(session, client, now: datetime) -> SyncRun`
  - `app.sync.refresh_catalog(session, client, now: datetime) -> int` (number of problems; does not commit)
  - `app.sync.catalog_is_stale(session, now) -> bool` (empty, or newest `updated_at` older than 7 days)
  - `app.sync.import_solves(session, client, lines: list[str], now: datetime) -> tuple[list[str], list[str]]` → `(imported_slugs, unknown_lines)`; commits
  - `app.sync.parse_slug(line: str) -> str | None`
  - `SyncRun.stats` keys: `solves_added`, `tasks_completed`, `catalog_refreshed` (bool), `problems_added`, `solved` (LeetCode's `{All, Easy, Medium, Hard}` totals)

- [ ] **Step 1: Write the failing tests**

`server/tests/test_sync.py`:
```python
from datetime import date, datetime, timedelta

from sqlmodel import select

from app.leetcode import (CatalogProblem, LeetCodeError, Profile, RecentAc)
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
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_sync.py`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.sync'`.

- [ ] **Step 3: Implement store**

`server/app/store.py`:
```python
from sqlmodel import Session

from .models import AppSettings


def get_settings(session: Session) -> AppSettings:
    settings = session.get(AppSettings, 1)
    if settings is None:
        settings = AppSettings(id=1)
        session.add(settings)
        session.commit()
        session.refresh(settings)
    return settings
```

- [ ] **Step 4: Implement sync**

`server/app/sync.py`:
```python
import re
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func
from sqlmodel import Session, select

from .leetcode import CatalogProblem, LeetCodeError, Profile
from .models import ActivityDay, Problem, Solve, SyncRun, Task, TopicStat
from .store import get_settings

CATALOG_MAX_AGE = timedelta(days=7)
_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_URL_RE = re.compile(r"leetcode\.com/problems/([a-z0-9-]+)")


def _local_date(now: datetime, tz: str) -> date:
    return now.replace(tzinfo=UTC).astimezone(ZoneInfo(tz)).date()


def _upsert_problem(session: Session, p: CatalogProblem, now: datetime) -> bool:
    """Returns True if a new row was inserted."""
    row = session.get(Problem, p.slug)
    created = row is None
    if created:
        row = Problem(slug=p.slug, title=p.title, difficulty=p.difficulty)
    row.frontend_id, row.title, row.difficulty = p.frontend_id, p.title, p.difficulty
    row.tags, row.paid_only, row.ac_rate, row.updated_at = list(p.tags), p.paid_only, p.ac_rate, now
    session.add(row)
    return created


def catalog_is_stale(session: Session, now: datetime) -> bool:
    newest = session.exec(select(func.max(Problem.updated_at))).one()
    return newest is None or newest < now - CATALOG_MAX_AGE


def refresh_catalog(session: Session, client, now: datetime) -> int:
    problems = client.get_catalog()
    for p in problems:
        _upsert_problem(session, p, now)
    return len(problems)


def _upsert_solve(session: Session, slug: str, ts: datetime, source: str) -> bool:
    row = session.get(Solve, slug)
    if row is None:
        session.add(Solve(slug=slug, first_solved_at=ts, last_solved_at=ts, source=source))
        return True
    row.first_solved_at = min(row.first_solved_at, ts)
    row.last_solved_at = max(row.last_solved_at, ts)
    session.add(row)
    return False


def _apply_profile(session: Session, profile: Profile, today: date) -> tuple[int, int]:
    latest: dict[str, datetime] = {}
    added = 0
    for ac in profile.recent:
        added += _upsert_solve(session, ac.slug, ac.timestamp, "sync")
        latest[ac.slug] = max(latest.get(ac.slug, ac.timestamp), ac.timestamp)
    session.flush()

    for tag, solved in profile.tag_solved.items():
        stat = session.exec(
            select(TopicStat).where(TopicStat.date == today, TopicStat.tag_slug == tag)
        ).first()
        if stat is None:
            stat = TopicStat(date=today, tag_slug=tag, solved=solved)
        stat.solved = solved
        session.add(stat)

    for day, count in profile.calendar.items():
        row = session.get(ActivityDay, day) or ActivityDay(date=day, submissions=count)
        row.submissions = count
        session.add(row)

    completed = 0
    if latest:
        tasks = session.exec(
            select(Task).where(Task.kind == "lc_problem", Task.status == "todo",
                               Task.ref.in_(list(latest)))
        ).all()
        for task in tasks:
            ts = latest[task.ref]
            if ts >= task.created_at:
                task.status, task.completed_at = "done", ts
                session.add(task)
                completed += 1
    return added, completed


def _ensure_problems(session: Session, client, slugs: list[str], now: datetime) -> int:
    added = 0
    for slug in slugs:
        if session.get(Problem, slug) is not None:
            continue
        found = client.get_question(slug)
        if found is not None:
            _upsert_problem(session, found, now)
        else:
            session.add(Problem(slug=slug, title=slug.replace("-", " ").title(), difficulty="Medium",
                                updated_at=now))
        added += 1
    return added


def run_sync(session: Session, client, now: datetime) -> SyncRun:
    settings = get_settings(session)
    run = SyncRun(started_at=now)
    session.add(run)
    session.commit()
    session.refresh(run)
    run_id = run.id
    try:
        if not settings.leetcode_username:
            raise LeetCodeError("LeetCode username is not set (Settings)")
        profile = client.get_profile(settings.leetcode_username)
        solves_added, completed = _apply_profile(
            session, profile, _local_date(now, settings.timezone))
        refreshed = catalog_is_stale(session, now)
        if refreshed:
            refresh_catalog(session, client, now)
        session.flush()
        problems_added = _ensure_problems(session, client, [a.slug for a in profile.recent], now)
        run = session.get(SyncRun, run_id)
        run.status = "ok"
        run.stats = {"solves_added": solves_added, "tasks_completed": completed,
                     "catalog_refreshed": refreshed, "problems_added": problems_added,
                     "solved": profile.solved}
    except LeetCodeError as exc:
        session.rollback()
        run = session.get(SyncRun, run_id)
        run.status, run.error = "error", str(exc)
    run.finished_at = now
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def parse_slug(line: str) -> str | None:
    text = line.strip().lower()
    if not text:
        return None
    if m := _URL_RE.search(text):
        return m.group(1)
    return text if _SLUG_RE.match(text) else None


def import_solves(session: Session, client, lines: list[str], now: datetime
                  ) -> tuple[list[str], list[str]]:
    imported: list[str] = []
    unknown: list[str] = []
    for line in lines:
        if not line.strip():
            continue
        slug = parse_slug(line)
        if slug is None:
            unknown.append(line.strip())
            continue
        if session.get(Problem, slug) is None:
            found = client.get_question(slug)
            if found is None:
                unknown.append(line.strip())
                continue
            _upsert_problem(session, found, now)
        _upsert_solve(session, slug, now, "manual")
        imported.append(slug)
    session.commit()
    return imported, unknown
```

Note on the fake catalog: `FakeClient.get_catalog` lacks `coin-change`, so `_ensure_problems` fetches it singly; the test asserts `problems_added == 1`.

- [ ] **Step 5: Run tests**

Run: `pytest -q && ruff check .`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add server/app/store.py server/app/sync.py server/tests/test_sync.py
git commit -m "feat(server): sync LeetCode profile, catalog, and solve imports

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
