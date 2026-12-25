from dataclasses import asdict
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..planner import next_picks
from ..services.plans import get_or_create_plan, plan_payload, regenerate_plan
from ..services.snapshot import build_snapshot
from ..store import get_settings
from ..timeutil import local_date, week_start_of

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


def _today(session: Session, now) -> date:
    return local_date(now, get_settings(session).timezone)


def _require_monday(week_start: date) -> None:
    if week_start.weekday() != 0:
        raise HTTPException(status_code=422, detail="week_start must be a Monday")


@router.get("/plans/{week_start}")
def read_plan(week_start: date, session: Session = Depends(get_session),
              content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    _require_monday(week_start)
    plan = get_or_create_plan(session, content, week_start, _today(session, now), now)
    if plan is None:
        raise HTTPException(status_code=404, detail="No plan for this past week")
    return plan_payload(session, content, plan)


@router.post("/plans/{week_start}/regenerate")
def regenerate(week_start: date, session: Session = Depends(get_session),
               content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    _require_monday(week_start)
    today = _today(session, now)
    if week_start < week_start_of(today):
        raise HTTPException(status_code=422, detail="Cannot regenerate a past week")
    return plan_payload(session, content, regenerate_plan(session, content, week_start, today, now))


@router.get("/next")
def next_problems(session: Session = Depends(get_session), content=Depends(get_content_dep),
                  now=Depends(get_now)) -> dict:
    snap = build_snapshot(session, content, _today(session, now))
    return {"picks": [asdict(p) | {"url": f"https://leetcode.com/problems/{p.slug}/"}
                      for p in next_picks(snap)]}
