from datetime import date as Date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_now
from ..models import SatRecord
from ..services.sat import find, get_sat, problem_ids, redo, sat_payload, task_ids
from ..store import get_settings
from ..timeutil import local_date

router = APIRouter(prefix="/api/sat", dependencies=[Depends(require_auth)])


class Result(BaseModel):
    result: Literal["right", "missed"]


class Test(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    date: Date
    rw: int = Field(ge=200, le=800, multiple_of=10)
    math: int = Field(ge=200, le=800, multiple_of=10)


class Mistake(BaseModel):
    section: Literal["math", "rw"]
    skill: str = Field(max_length=60)
    why: Literal["concept", "careless", "misread", "time"]
    source: str = Field(default="", max_length=200)
    note: str = Field(default="", max_length=4000)


class Redo(BaseModel):
    right: bool


def _today(session: Session, now) -> Date:
    return local_date(now, get_settings(session).timezone)


def _known(ref: str, ids: set[str]) -> None:
    if ref not in ids:
        raise HTTPException(status_code=404, detail="That isn't in the SAT plan")


def _get(session: Session, kind: str, record_id: int) -> SatRecord:
    record = session.get(SatRecord, record_id)
    if record is None or record.kind != kind:
        raise HTTPException(status_code=404, detail="That is gone")
    return record


def _save(session: Session, record: SatRecord) -> dict:
    session.add(record)
    session.commit()
    return {"id": record.id}


def _drop(session: Session, record: SatRecord | None) -> Response:
    if record is not None:
        session.delete(record)
        session.commit()
    return Response(status_code=204)


def _check_skill(body: Mistake) -> None:
    if body.skill not in get_sat()["skills"][body.section]:
        raise HTTPException(status_code=422, detail="Pick a skill from the list")


@router.get("")
def sat(session: Session = Depends(get_session), now=Depends(get_now)) -> dict:
    return sat_payload(session, _today(session, now))


@router.put("/tasks/{task_id}")
def finish(task_id: str, session: Session = Depends(get_session), now=Depends(get_now)) -> dict:
    _known(task_id, task_ids())
    record = find(session, "task", task_id) or SatRecord(kind="task", ref=task_id, created_at=now)
    return _save(session, record)


@router.delete("/tasks/{task_id}", status_code=204)
def reopen(task_id: str, session: Session = Depends(get_session)) -> Response:
    return _drop(session, find(session, "task", task_id))


@router.put("/problems/{problem_id}")
def mark(problem_id: str, body: Result, session: Session = Depends(get_session),
         now=Depends(get_now)) -> dict:
    _known(problem_id, problem_ids())
    record = find(session, "problem", problem_id) or SatRecord(
        kind="problem", ref=problem_id, created_at=now)
    record.data = body.model_dump()
    return _save(session, record)


@router.delete("/problems/{problem_id}", status_code=204)
def unmark(problem_id: str, session: Session = Depends(get_session)) -> Response:
    return _drop(session, find(session, "problem", problem_id))


@router.post("/tests", status_code=201)
def add_test(body: Test, session: Session = Depends(get_session), now=Depends(get_now)) -> dict:
    if body.date > _today(session, now):
        raise HTTPException(status_code=422, detail="Pick today or an earlier day")
    return _save(session, SatRecord(kind="test", data=body.model_dump(mode="json"), created_at=now))


@router.delete("/tests/{record_id}", status_code=204)
def remove_test(record_id: int, session: Session = Depends(get_session)) -> Response:
    return _drop(session, _get(session, "test", record_id))


@router.post("/mistakes", status_code=201)
def add_mistake(body: Mistake, session: Session = Depends(get_session),
                now=Depends(get_now)) -> dict:
    _check_skill(body)
    today = _today(session, now)
    data = {**body.model_dump(), "date": str(today), **redo(0, today)}
    return _save(session, SatRecord(kind="mistake", data=data, created_at=now))


@router.put("/mistakes/{record_id}")
def edit_mistake(record_id: int, body: Mistake, session: Session = Depends(get_session)) -> dict:
    _check_skill(body)
    record = _get(session, "mistake", record_id)
    record.data = {**record.data, **body.model_dump()}
    return _save(session, record)


@router.post("/mistakes/{record_id}/redo")
def redo_mistake(record_id: int, body: Redo, session: Session = Depends(get_session),
                 now=Depends(get_now)) -> dict:
    record = _get(session, "mistake", record_id)
    step = record.data["step"] + 1 if body.right else 0
    record.data = {**record.data, **redo(step, _today(session, now))}
    return _save(session, record)


@router.delete("/mistakes/{record_id}", status_code=204)
def remove_mistake(record_id: int, session: Session = Depends(get_session)) -> Response:
    return _drop(session, _get(session, "mistake", record_id))
