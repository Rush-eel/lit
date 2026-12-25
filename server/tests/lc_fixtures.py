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
