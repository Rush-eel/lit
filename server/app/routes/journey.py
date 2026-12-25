from datetime import date as Date

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..models import Task
from ..services.journey import journey_payload, recap_payload
from ..services.short_day import shorten_day
from ..store import get_settings
from ..timeutil import local_date, week_start_of

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


def _today(session: Session, now) -> Date:
    return local_date(now, get_settings(session).timezone)


@router.get("/journey")
def journey(session: Session = Depends(get_session), content=Depends(get_content_dep),
            now=Depends(get_now)) -> dict:
    return journey_payload(session, content, _today(session, now))


@router.get("/recap/{week_start}")
def recap(week_start: Date, session: Session = Depends(get_session),
          content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    today = _today(session, now)
    if week_start.weekday() != 0:
        raise HTTPException(status_code=422, detail="week_start must be a Monday")
    if week_start > week_start_of(today):
        raise HTTPException(status_code=404, detail="That week hasn't started")
    return recap_payload(session, content, week_start, today)


@router.post("/today/short")
def short_day(session: Session = Depends(get_session), content=Depends(get_content_dep),
              now=Depends(get_now)) -> dict:
    result = shorten_day(session, content, _today(session, now), now)
    if result is None:
        raise HTTPException(status_code=409, detail="Nothing on today's plan to move")
    return result


class Moved(BaseModel):
    id: int
    date: Date
    sort_order: int


class ShortDayUndo(BaseModel):
    task_id: int
    moved: list[Moved] = Field(max_length=100)


@router.post("/today/short/undo", status_code=204)
def undo_short_day(body: ShortDayUndo, session: Session = Depends(get_session)) -> Response:
    tiny = session.get(Task, body.task_id)
    if tiny is not None and tiny.status != "done":
        session.delete(tiny)
    for m in body.moved:
        task = session.get(Task, m.id)
        if task is not None and task.status == "todo":
            task.date, task.sort_order = m.date, m.sort_order
            session.add(task)
    session.commit()
    return Response(status_code=204)
