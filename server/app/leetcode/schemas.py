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
