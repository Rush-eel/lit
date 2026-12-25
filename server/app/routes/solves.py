from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_leetcode, get_now
from ..leetcode import LeetCodeError
from ..sync import import_solves

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


class ImportBody(BaseModel):
    lines: list[str] = Field(max_length=2000)


@router.post("/solves/import")
def import_route(body: ImportBody, session: Session = Depends(get_session),
                 client=Depends(get_leetcode), now=Depends(get_now)) -> dict:
    try:
        imported, unknown = import_solves(session, client, body.lines, now)
    except LeetCodeError as exc:
        session.rollback()
        raise HTTPException(status_code=502, detail="Could not reach LeetCode") from exc
    return {"imported": imported, "unknown": unknown}
