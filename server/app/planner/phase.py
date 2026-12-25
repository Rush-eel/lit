from datetime import date, timedelta

from ..content import Content
from .types import PlannerSettings

CONTEST_FINAL_DAYS = 14


def phase_for(settings: PlannerSettings, week_start: date) -> str:
    if settings.phase2_start_date and week_start >= settings.phase2_start_date:
        return "phase2"
    if settings.contest_date and week_start >= settings.contest_date - timedelta(
            days=CONTEST_FINAL_DAYS):
        return "contest_final"
    return "phase1"


def track_budgets(content: Content, phase: str, weekly_minutes: float,
                  active: set[str] | None = None) -> dict[str, float]:
    mix = {t: p for t, p in content.phase_mix[phase].items() if p > 0}
    if active is not None:
        mix = {t: p for t, p in mix.items() if t in active}
    total = sum(mix.values())
    if not total:
        return {}
    return {t: weekly_minutes * p / total for t, p in mix.items()}
