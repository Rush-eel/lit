"""When a problem should come back, from how the past attempts went."""
from collections.abc import Sequence
from datetime import date, timedelta

# Days until the next review after 1, 2, 3 and 4 or more clean solves in a row.
CLEAN_DAYS = (7, 21, 45, 90)
HINT_DAYS = 5
STUCK_DAYS = 2


def next_review(history: Sequence[tuple[date, str]]) -> date:
    """`history` is (day, outcome) pairs, oldest first, with at least one."""
    day, last = history[-1]
    if last == "stuck":
        return day + timedelta(days=STUCK_DAYS)
    if last == "hint":
        return day + timedelta(days=HINT_DAYS)
    clean = 0
    for _, outcome in reversed(history):
        if outcome != "solved":
            break
        clean += 1
    return day + timedelta(days=CLEAN_DAYS[min(clean, len(CLEAN_DAYS)) - 1])
