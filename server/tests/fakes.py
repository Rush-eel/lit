from datetime import date, datetime

from app.leetcode import CatalogProblem, LeetCodeUserNotFound, Profile, RecentAc

NOW = datetime(2026, 12, 23, 15, 0)  # Wednesday


def cp(slug, diff="Easy", tags=("array",), paid=False, ac=50.0):
    return CatalogProblem(slug=slug, frontend_id="0", title=slug.replace("-", " ").title(),
                          difficulty=diff, paid_only=paid, ac_rate=ac, tags=list(tags))


class FakeLeetCode:
    def __init__(self):
        self.catalog = [cp("two-sum", tags=("array", "hash-table")),
                        cp("climbing-stairs", tags=("dynamic-programming",)),
                        cp("house-robber", "Medium", ("dynamic-programming",))]
        self.recent = [RecentAc(slug="two-sum", timestamp=datetime(2026, 12, 22, 10, 0))]
        self.tag_solved = {"array": 4, "hash-table": 2}
        self.profile_calls: list[str] = []

    def get_profile(self, username):
        self.profile_calls.append(username)
        if username == "nobody":
            raise LeetCodeUserNotFound("LeetCode user not found: nobody")
        return Profile(username=username, solved={"All": 1, "Easy": 1, "Medium": 0, "Hard": 0},
                       tag_solved=self.tag_solved, streak=2, total_active_days=5,
                       calendar={date(2026, 12, 22): 3}, recent=self.recent)

    def get_catalog(self):
        return list(self.catalog)

    def get_question(self, slug):
        return next((p for p in self.catalog if p.slug == slug), None)
