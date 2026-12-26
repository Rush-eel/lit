"""The SAT section: a fixed plan up to the test, and what has been done of it."""
from datetime import date, timedelta
from functools import lru_cache

import yaml
from sqlmodel import Session, col, select

from ..content import CONTENT_DIR
from ..models import SatRecord

REDO_DAYS = (3, 10, 21)  # a mistake comes back after these gaps, then counts as fixed


@lru_cache
def get_sat() -> dict:
    return yaml.safe_load((CONTENT_DIR / "sat.yaml").read_text())


def task_ids() -> set[str]:
    return {t["id"] for t in get_sat()["tasks"]}


def problem_ids() -> set[str]:
    return {p["id"] for g in get_sat()["groups"] for p in g["problems"]}


def redo(step: int, today: date) -> dict:
    """When a mistake comes back, `step` right answers in. No date once it's fixed."""
    due = str(today + timedelta(days=REDO_DAYS[step])) if step < len(REDO_DAYS) else None
    return {"step": step, "due": due}


def find(session: Session, kind: str, ref: str) -> SatRecord | None:
    return session.exec(
        select(SatRecord).where(SatRecord.kind == kind, SatRecord.ref == ref)).first()


def sat_payload(session: Session, today: date) -> dict:
    plan = get_sat()
    saved: dict[str, list[SatRecord]] = {"task": [], "problem": [], "test": [], "mistake": []}
    for r in session.exec(select(SatRecord).order_by(col(SatRecord.id))):
        saved[r.kind].append(r)
    done = {r.ref for r in saved["task"]}
    results = {r.ref: r.data["result"] for r in saved["problem"]}
    tests = sorted(({"id": r.id, **r.data} for r in saved["test"]), key=lambda t: (t["date"], t["id"]))
    return {
        **plan,
        "today": today,
        "tasks": [{"url": None, "page": None, "note": None, **t, "done": t["id"] in done}
                  for t in plan["tasks"]],
        "groups": [{**g, "problems": [
            {**p, "url": f"https://www.bedrockprep.com/problems/p_{p['id']}",
             "result": results.get(p["id"])} for p in g["problems"]]} for g in plan["groups"]],
        "resources": [{"minutes": None, **r} for r in plan["resources"]],
        "tests": tests,
        "mistakes": [{"id": r.id, **r.data} for r in reversed(saved["mistake"])],
    }
