from collections import Counter
from datetime import date as Date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import or_
from sqlmodel import Session, select

from ..auth import require_auth
from ..content import TRACK_IDS, Content, session_refs, split_ref
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..models import ResourceDone, Task
from ..services.journal import place_review
from ..services.views import task_view
from ..store import get_settings
from ..timeutil import local_date

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


def _check_track(v: str | None) -> str | None:
    if v is not None and v not in TRACK_IDS:
        raise ValueError(f"unknown track '{v}'")
    return v


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    date: Date
    est_minutes: int = Field(default=30, gt=0, le=600)
    track: str | None = None

    @field_validator("track")
    @classmethod
    def _track(cls, v: str | None) -> str | None:
        return _check_track(v)


class TaskPatch(BaseModel):
    status: Literal["todo", "done", "skipped"] | None = None
    date: Date | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    sort_order: int | None = None
    est_minutes: int | None = Field(default=None, gt=0, le=600)


def _set_status(session: Session, content: Content, task: Task, status: str, now) -> None:
    """Sets the status and keeps ResourceDone in step: done once every session of it is done."""
    resource = content.resource(split_ref(task.ref)[0]) \
        if task.ref and task.kind in ("reading", "practice") else None
    was_done = task.status == "done"
    task.status = status
    task.completed_at = now if status == "done" else None
    if resource is None or resource.repeat or was_done == (status == "done"):
        return
    done = Counter(session.exec(select(Task.ref).where(
        Task.status == "done", Task.id != task.id,
        or_(Task.ref == resource.id, Task.ref.startswith(f"{resource.id}#", autoescape=True)))))

    parts = session_refs(resource)

    def rounds(refs: Counter) -> int:
        """Times the whole resource was worked through."""
        whole = refs[resource.id]
        return whole if parts == [resource.id] else whole + min(refs[p] for p in parts)

    without, with_task = rounds(done), rounds(done + Counter([task.ref]))
    row = session.get(ResourceDone, resource.id)
    if status == "done" and with_task > without and row is None:
        session.add(ResourceDone(resource_id=resource.id, done_at=now))
    elif status != "done" and with_task > without == 0 and row is not None:
        session.delete(row)


def _get(session: Session, task_id: int) -> Task:
    task = session.get(Task, task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


@router.get("/tasks")
def list_tasks(from_: Date = Query(alias="from"), to: Date = Query(),
               session: Session = Depends(get_session),
               content=Depends(get_content_dep)) -> list[dict]:
    if to < from_:
        raise HTTPException(status_code=422, detail="'to' must be on or after 'from'")
    rows = session.exec(select(Task).where(Task.date >= from_, Task.date <= to)
                        .order_by(Task.date, Task.sort_order, Task.id)).all()
    return [task_view(t, content) for t in rows]


@router.post("/tasks", status_code=201)
def create_task(body: TaskCreate, session: Session = Depends(get_session),
                content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    task = Task(date=body.date, title=body.title, kind="custom", track=body.track,
                est_minutes=body.est_minutes, created_at=now)
    session.add(task)
    session.commit()
    session.refresh(task)
    return task_view(task, content)


@router.patch("/tasks/{task_id}")
def update_task(task_id: int, body: TaskPatch, session: Session = Depends(get_session),
                content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    task = _get(session, task_id)
    was = task.status
    if body.status is not None and body.status != task.status:
        _set_status(session, content, task, body.status, now)
        if task.kind == "lc_problem" and task.ref and "done" in (body.status, was):
            # Finishing a review moves the next one along, with or without a journal entry.
            session.add(task)
            session.flush()
            place_review(session, task.ref, local_date(now, get_settings(session).timezone), now,
                         keep=task.id)
    for field in ("date", "title", "sort_order", "est_minutes"):
        value = getattr(body, field)
        if value is not None:
            setattr(task, field, value)
    session.add(task)
    session.commit()
    session.refresh(task)
    return task_view(task, content)


@router.delete("/tasks/{task_id}", status_code=204)
def delete_task(task_id: int, session: Session = Depends(get_session),
                content=Depends(get_content_dep), now=Depends(get_now)) -> Response:
    task = _get(session, task_id)
    if task.status == "done":
        _set_status(session, content, task, "todo", now)  # un-marks its resource, if any
    session.delete(task)
    session.commit()
    return Response(status_code=204)
