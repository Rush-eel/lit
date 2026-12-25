from datetime import date, timedelta

from ..content import TRACK_IDS
from .coding import PRACTICE_REF
from .types import Draft, ExistingTask, PlannedTask


def study_dates(week_start: date, study_days: tuple[int, ...] | list[int],
                from_date: date) -> list[date]:
    days = (week_start + timedelta(days=wd - 1) for wd in sorted(study_days))
    return [d for d in days if d >= from_date]


def _interleave(drafts: list[Draft]) -> list[Draft]:
    queues = {t: [d for d in drafts if d.track == t] for t in TRACK_IDS}
    out: list[Draft] = []
    while any(queues.values()):
        for t in TRACK_IDS:
            if queues[t]:
                out.append(queues[t].pop(0))
    return out


def _task(day: date, d: Draft) -> PlannedTask:
    return PlannedTask(date=day, title=d.title, kind=d.kind, ref=d.ref, track=d.track,
                       est_minutes=d.est_minutes)


def schedule(drafts: list[Draft], dates: list[date], daily_capacity: float,
             kept: list[ExistingTask]) -> list[PlannedTask]:
    if not dates:
        return []
    cap = {d: float(daily_capacity) for d in dates}
    for t in kept:
        if not t.is_custom and t.date in cap:
            cap[t.date] -= t.est_minutes
    out: list[PlannedTask] = []
    for d in drafts:
        if d.ref == PRACTICE_REF:
            cap[dates[-1]] -= d.est_minutes
            out.append(_task(dates[-1], d))
    for d in _interleave([d for d in drafts if d.ref != PRACTICE_REF]):
        open_days = [x for x in dates if d.not_before is None or x >= d.not_before] or dates[-1:]
        day = next((x for x in open_days if cap[x] >= d.est_minutes), None)
        if day is None:
            day = max(open_days, key=lambda x: (cap[x], -dates.index(x)))
        cap[day] -= d.est_minutes
        out.append(_task(day, d))
    return sorted(out, key=lambda t: t.date)  # stable: keeps interleaved order within a day
