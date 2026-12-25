from datetime import date

from app.models import AppSettings, Problem

MON = date(2026, 12, 21)
WED = date(2026, 12, 23)


def seed_settings(session, **overrides) -> AppSettings:
    s = session.get(AppSettings, 1) or AppSettings(id=1)
    for k, v in {"leetcode_username": "me", "weekly_hours": 6.0, **overrides}.items():
        setattr(s, k, v)
    session.add(s)
    session.commit()
    return s


def seed_problems(session) -> None:
    rows = [
        ("contains-duplicate", "Contains Duplicate", "Easy", ["array", "hash-table"], 63.0),
        ("valid-anagram", "Valid Anagram", "Easy", ["hash-table", "string"], 66.0),
        ("two-sum", "Two Sum", "Easy", ["array", "hash-table"], 55.0),
        ("group-anagrams", "Group Anagrams", "Medium", ["array", "hash-table"], 70.0),
        ("top-k-frequent-elements", "Top K Frequent Elements", "Medium",
         ["array", "hash-table"], 64.0),
    ]
    for slug, title, diff, tags, ac in rows:
        session.add(Problem(slug=slug, title=title, difficulty=diff, tags=tags, ac_rate=ac))
    session.commit()
