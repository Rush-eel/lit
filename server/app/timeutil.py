from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo


def utcnow() -> datetime:
    """Naive UTC datetime; the only clock source for stored timestamps."""
    return datetime.now(UTC).replace(tzinfo=None)


def today_in(tz: str) -> date:
    return datetime.now(ZoneInfo(tz)).date()


def week_start_of(d: date) -> date:
    return d - timedelta(days=d.weekday())


def local_date(now: datetime, tz: str) -> date:
    """Calendar date in `tz` for a naive-UTC `now`."""
    return now.replace(tzinfo=UTC).astimezone(ZoneInfo(tz)).date()
