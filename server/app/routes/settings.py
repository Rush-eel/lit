from datetime import date, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_leetcode, get_now
from ..leetcode import LeetCodeError, LeetCodeUserNotFound
from ..models import AppSettings
from ..store import get_settings
from ..sync import run_sync

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


class SettingsBody(BaseModel):
    leetcode_username: str | None = None
    contest_date: date | None = None
    phase2_start_date: date | None = None
    weekly_hours: float = Field(gt=0, le=80)
    study_days: list[int] = Field(min_length=1)
    timezone: str = "UTC"

    @field_validator("leetcode_username")
    @classmethod
    def _strip(cls, v: str | None) -> str | None:
        return (v or "").strip() or None

    @field_validator("study_days")
    @classmethod
    def _days(cls, v: list[int]) -> list[int]:
        if any(d < 1 or d > 7 for d in v):
            raise ValueError("study days must be ISO weekdays 1-7")
        return sorted(set(v))

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError(f"unknown timezone '{v}'") from exc
        return v


def settings_dict(s: AppSettings) -> dict:
    return {
        "leetcode_username": s.leetcode_username,
        "contest_date": s.contest_date,
        "phase2_start_date": s.phase2_start_date,
        "weekly_hours": s.weekly_hours,
        "study_days": list(s.study_days),
        "timezone": s.timezone,
    }


@router.get("/settings")
def read_settings(session: Session = Depends(get_session)) -> dict:
    return settings_dict(get_settings(session))


@router.put("/settings")
def update_settings(body: SettingsBody, session: Session = Depends(get_session),
                    client=Depends(get_leetcode), now=Depends(get_now)) -> dict:
    s = get_settings(session)
    username_changed = body.leetcode_username and body.leetcode_username != s.leetcode_username
    if username_changed:
        try:
            client.get_profile(body.leetcode_username)
        except LeetCodeUserNotFound as exc:
            raise HTTPException(status_code=422, detail="LeetCode user not found") from exc
        except LeetCodeError as exc:
            raise HTTPException(status_code=502, detail="Could not reach LeetCode") from exc

    s.leetcode_username = body.leetcode_username
    s.contest_date = body.contest_date
    s.phase2_start_date = body.phase2_start_date or (
        body.contest_date + timedelta(days=1) if body.contest_date else None)
    s.weekly_hours = body.weekly_hours
    s.study_days = body.study_days
    s.timezone = body.timezone
    session.add(s)
    session.commit()
    session.refresh(s)
    if username_changed:
        run_sync(session, client, now)
    return settings_dict(s)
