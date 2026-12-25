from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from ..auth import require_auth, require_auth_or_cron
from ..db import get_session
from ..deps import get_leetcode, get_now
from ..leetcode import LeetCodeError
from ..models import SyncRun
from ..sync import refresh_catalog, run_sync

router = APIRouter(prefix="/api")


# GET as well as POST: Vercel Cron sends GET. Separate decorators keep OpenAPI operation ids unique.
@router.get("/sync", dependencies=[Depends(require_auth_or_cron)])
@router.post("/sync", dependencies=[Depends(require_auth_or_cron)])
def sync_now(session: Session = Depends(get_session), client=Depends(get_leetcode),
             now=Depends(get_now)) -> SyncRun:
    return run_sync(session, client, now)


@router.get("/sync/status", dependencies=[Depends(require_auth)])
def sync_status(session: Session = Depends(get_session)) -> SyncRun | None:
    return session.exec(select(SyncRun).order_by(SyncRun.id.desc())).first()


@router.post("/catalog/refresh", dependencies=[Depends(require_auth)])
def catalog_refresh(session: Session = Depends(get_session), client=Depends(get_leetcode),
                    now=Depends(get_now)) -> dict:
    try:
        count = refresh_catalog(session, client, now)
    except LeetCodeError as exc:
        session.rollback()
        raise HTTPException(status_code=502, detail="Could not reach LeetCode") from exc
    session.commit()
    return {"problems": count}
