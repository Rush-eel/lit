from dataclasses import replace

from ..content import Resource, session_refs, split_ref
from .focus import quant_topic_queue
from .types import Draft, FocusTopic, Snapshot


def _sessions(snap: Snapshot, r: Resource, excluded: set[str]) -> list[Draft]:
    """The resource's unfinished sessions, in order. Long resources are split into several."""
    if r.id in excluded or (not r.repeat and r.id in snap.resources_done):
        return []
    refs = session_refs(r)
    # Usually 0 rounds. More if the resource was finished and then un-ticked on the roadmap.
    rounds = min(snap.sessions_done.get(ref, 0) for ref in refs)
    todo = [ref for ref in refs if snap.sessions_done.get(ref, 0) == rounds]
    drafts = []
    for ref in todo:
        if ref in excluded:
            continue
        _, part, parts = split_ref(ref)
        title = r.title if parts == 1 else f"{r.title} (part {part} of {parts})"
        drafts.append(Draft(title=title, kind="practice" if r.type == "practice" else "reading",
                            ref=ref, track="", est_minutes=round(r.est_minutes / parts)))
    return drafts


def quant_drafts(snap: Snapshot, track: str, budget: float, excluded: set[str],
                 started: bool = False) -> tuple[FocusTopic | None, list[Draft]]:
    queue = quant_topic_queue(snap, track)
    if not queue:
        return None, []
    first, reason = queue[0]
    # A week's first session is added even over budget, unless the track already has some.
    focus = FocusTopic(track=track, topic_id=first.id, reason=reason)
    drafts: list[Draft] = []
    remaining = budget
    if remaining <= 0:
        return focus, drafts
    for topic, _ in queue:
        for r in topic.resources:
            for d in _sessions(snap, r, excluded):
                if d.est_minutes > remaining and (drafts or started):
                    return focus, drafts  # keep syllabus order: stop at the first that doesn't fit
                drafts.append(replace(d, track=track))
                remaining -= d.est_minutes
                if remaining <= 0:
                    return focus, drafts
    return focus, drafts
