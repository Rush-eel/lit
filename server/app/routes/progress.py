from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_content_dep, get_now
from ..models import ResourceDone, TopicProgress
from ..services.progress import progress_payload, roadmap_payload
from ..store import get_settings
from ..timeutil import local_date

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


class TopicProgressBody(BaseModel):
    status: Literal["not_started", "in_progress", "done"]
    confidence: int | None = Field(default=None, ge=1, le=5)


def _today(session, now):
    return local_date(now, get_settings(session).timezone)


@router.get("/progress")
def progress(session: Session = Depends(get_session), content=Depends(get_content_dep),
             now=Depends(get_now)) -> dict:
    return progress_payload(session, content, _today(session, now))


@router.get("/roadmap")
def roadmap(session: Session = Depends(get_session), content=Depends(get_content_dep),
            now=Depends(get_now)) -> dict:
    return roadmap_payload(session, content, _today(session, now))


@router.put("/topics/{topic_id}/progress")
def set_topic_progress(topic_id: str, body: TopicProgressBody,
                       session: Session = Depends(get_session),
                       content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    if topic_id not in content.topics:
        raise HTTPException(status_code=404, detail="Unknown topic")
    row = session.get(TopicProgress, topic_id) or TopicProgress(topic_id=topic_id)
    row.status, row.confidence, row.updated_at = body.status, body.confidence, now
    session.add(row)
    session.commit()
    return {"topic_id": topic_id, "status": row.status, "confidence": row.confidence}


def _require_resource(content, resource_id: str) -> None:
    if content.resource(resource_id) is None:
        raise HTTPException(status_code=404, detail="Unknown resource")


@router.put("/resources/{resource_id}/done")
def mark_resource_done(resource_id: str, session: Session = Depends(get_session),
                       content=Depends(get_content_dep), now=Depends(get_now)) -> dict:
    _require_resource(content, resource_id)
    if session.get(ResourceDone, resource_id) is None:
        session.add(ResourceDone(resource_id=resource_id, done_at=now))
        session.commit()
    return {"resource_id": resource_id, "done": True}


@router.delete("/resources/{resource_id}/done")
def unmark_resource_done(resource_id: str, session: Session = Depends(get_session),
                         content=Depends(get_content_dep)) -> dict:
    _require_resource(content, resource_id)
    row = session.get(ResourceDone, resource_id)
    if row is not None:
        session.delete(row)
        session.commit()
    return {"resource_id": resource_id, "done": False}
