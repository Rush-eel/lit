from datetime import date, datetime

import pytest

from app.leetcode import LeetCodeClient, LeetCodeError, LeetCodeSchemaError, LeetCodeUserNotFound
from tests.lc_fixtures import (
    CATALOG_PAGE,
    PROFILE_OK,
    QUESTION_NULL,
    QUESTION_OK,
    USER_NOT_FOUND,
    mock_http,
)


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
