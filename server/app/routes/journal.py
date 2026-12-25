import re
from datetime import date as Date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import case, func
from sqlmodel import Session, col, or_, select

from ..auth import require_auth
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..models import Attempt, Problem
from ..services.journal import journal_payload, place_review, problem_view, settle_tasks
from ..store import get_settings
from ..timeutil import local_date

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])

Note = Field(default="", max_length=4000)
_URL = re.compile(r"leetcode\.com/problems/([a-z0-9-]+)")


class Entry(BaseModel):
    date: Date
    outcome: Literal["solved", "hint", "stuck"]
    tries: int = Field(default=1, ge=1, le=99)
    minutes: int | None = Field(default=None, ge=1, le=600)
    struggle: str = Note
    improve: str = Note
    idea: str = Note


def _today(session: Session, now) -> Date:
    return local_date(now, get_settings(session).timezone)


def _not_ahead(day: Date, today: Date) -> None:
    if day > today:
        raise HTTPException(status_code=422, detail="Pick today or an earlier day")


def _get(session: Session, attempt_id: int) -> Attempt:
    attempt = session.get(Attempt, attempt_id)
    if attempt is None:
        raise HTTPException(status_code=404, detail="That entry is gone")
    return attempt


@router.get("/journal")
def journal(session: Session = Depends(get_session), content=Depends(get_content_dep),
            now=Depends(get_now)) -> dict:
    return journal_payload(session, content, _today(session, now))


@router.get("/problems")
def find_problems(q: str = Query(min_length=1, max_length=200),
                  session: Session = Depends(get_session),
                  content=Depends(get_content_dep)) -> list[dict]:
    """Up to 8 problems by title, number, slug or LeetCode link; the closest titles first."""
    text = q.strip().lower()
    if link := _URL.search(text):
        text = link.group(1)
    if not text:
        return []
    title = func.lower(Problem.title)
    exact = or_(title == text, Problem.slug == text, Problem.frontend_id == text)
    starts = title.startswith(text, autoescape=True)
    rows = session.exec(
        select(Problem)
        .where(or_(exact, title.contains(text, autoescape=True),
                   col(Problem.slug).contains(text, autoescape=True)))
        .order_by(case((exact, 0), (starts, 1), else_=2), func.length(Problem.title), Problem.slug)
        .limit(8))
    return [problem_view(p, p.slug, content) for p in rows]


@router.post("/journal/{slug}", status_code=201)
def write(slug: str, body: Entry, session: Session = Depends(get_session),
          now=Depends(get_now)) -> dict:
    if session.get(Problem, slug) is None:
        raise HTTPException(status_code=404, detail="Problem not found")
    today = _today(session, now)
    _not_ahead(body.date, today)
    attempt = Attempt(slug=slug, created_at=now, **body.model_dump())
    session.add(attempt)
    session.flush()
    if body.date == today:
        settle_tasks(session, slug, body.outcome, today, now)
    place_review(session, slug, today, now)
    session.commit()
    return {"id": attempt.id}


@router.put("/journal/entries/{attempt_id}")
def rewrite(attempt_id: int, body: Entry, session: Session = Depends(get_session),
            now=Depends(get_now)) -> dict:
    attempt = _get(session, attempt_id)
    today = _today(session, now)
    _not_ahead(body.date, today)
    # Fixing a note leaves the plan alone; a different day or outcome changes when it is due.
    replan = (attempt.date, attempt.outcome) != (body.date, body.outcome)
    for key, value in body.model_dump().items():
        setattr(attempt, key, value)
    session.add(attempt)
    session.flush()
    if replan:
        place_review(session, attempt.slug, today, now)
    session.commit()
    return {"id": attempt.id}


@router.delete("/journal/entries/{attempt_id}", status_code=204)
def erase(attempt_id: int, session: Session = Depends(get_session),
          now=Depends(get_now)) -> Response:
    attempt = _get(session, attempt_id)
    slug = attempt.slug
    session.delete(attempt)
    session.flush()
    place_review(session, slug, _today(session, now), now)
    session.commit()
    return Response(status_code=204)
