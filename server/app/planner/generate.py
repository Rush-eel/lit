from collections import defaultdict
from datetime import date, timedelta

from ..content import TRACK_IDS
from .coding import PRACTICE_REF, candidate_queues, coding_drafts, difficulty_mix, effective_mix
from .focus import quant_topic_queue, rank_coding_topics
from .phase import phase_for, track_budgets
from .quant import quant_drafts
from .schedule import schedule, study_dates
from .types import DIFFICULTIES, ExistingTask, Pick, Snapshot, WeeklyPlan


def generate_plan(snap: Snapshot, week_start: date,
                  existing: list[ExistingTask] | tuple = (),
                  planned_elsewhere: frozenset[str] = frozenset()) -> WeeklyPlan:
    s = snap.settings
    content = snap.content
    phase = phase_for(s, week_start)
    weekly = s.weekly_hours * 60
    all_dates = study_dates(week_start, s.study_days, week_start)
    dates = study_dates(week_start, s.study_days, max(week_start, snap.today))
    daily = weekly / len(all_dates) if all_dates else 0.0

    kept = [t for t in existing if not t.is_custom]
    kept_by_track: dict[str, float] = defaultdict(float)
    kept_by_day: dict[date, float] = defaultdict(float)
    for t in kept:
        if t.track:
            kept_by_track[t.track] += t.est_minutes
        kept_by_day[t.date] += t.est_minutes
    capacity_left = sum(max(daily - kept_by_day[d], 0) for d in dates)

    mix_tracks = [t for t, pct in content.phase_mix[phase].items() if pct > 0]
    active = {t for t in mix_tracks if t == "coding" or quant_topic_queue(snap, t)}
    budgets = track_budgets(content, phase, weekly, active)
    remaining = {t: max(b - kept_by_track[t], 0.0) for t, b in budgets.items()}
    total = sum(remaining.values())
    if total > capacity_left:
        factor = capacity_left / total if total else 0.0
        remaining = {t: v * factor for t, v in remaining.items()}

    in_week = {t.ref for t in existing if t.ref}
    excluded = in_week | planned_elsewhere
    plan = WeeklyPlan(week_start=week_start, phase=phase, hours_budget=s.weekly_hours)
    drafts = []
    if "coding" in remaining:
        focus, coding = coding_drafts(snap, remaining["coding"], excluded, phase,
                                      include_practice=PRACTICE_REF not in in_week,
                                      week_end=week_start + timedelta(days=6))
        plan.focus += focus
        drafts += coding
    for track in TRACK_IDS:
        if track == "coding" or track not in remaining:
            continue
        focus_topic, quant = quant_drafts(snap, track, remaining[track], excluded,
                                          started=kept_by_track[track] > 0)
        if focus_topic:
            plan.focus.append(focus_topic)
        drafts += quant
    plan.tasks = schedule(drafts, dates, daily, kept)
    return plan


def next_picks(snap: Snapshot, n: int = 3) -> list[Pick]:
    lists = []
    for st in rank_coding_topics(snap)[:2]:
        queues = candidate_queues(snap, st.topic, set())
        mix = effective_mix(difficulty_mix(st.solved), {d for d, q in queues.items() if q})
        order = sorted(mix, key=lambda d: (-mix[d], DIFFICULTIES.index(d)))
        lists.append((st, [p for d in order for p in queues[d]]))
    picks: list[Pick] = []
    seen: set[str] = set()
    while len(picks) < n and any(items for _, items in lists):
        for st, items in lists:
            while items and items[0].slug in seen:
                items.pop(0)
            if items and len(picks) < n:
                p = items.pop(0)
                seen.add(p.slug)
                picks.append(Pick(slug=p.slug, title=p.title, difficulty=p.difficulty,
                                  topic_id=st.topic.id, reason=st.reason))
    return picks
