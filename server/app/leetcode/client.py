from concurrent.futures import ThreadPoolExecutor
from typing import Any

import httpx
from pydantic import ValidationError

from .schemas import CatalogProblem, Profile, _RawQuestion, _RawRecent, _RawUser, build_profile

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
