from .focus import quant_topic_queue
from .types import Draft, FocusTopic, Snapshot


def quant_drafts(snap: Snapshot, track: str, budget: float, excluded: set[str]
                 ) -> tuple[FocusTopic | None, list[Draft]]:
    queue = quant_topic_queue(snap, track)
    if not queue:
        return None, []
    first, reason = queue[0]
    focus = FocusTopic(track=track, topic_id=first.id, reason=reason)
    drafts: list[Draft] = []
    remaining = budget
    if remaining <= 0:
        return focus, drafts
    for topic, _ in queue:
        for r in topic.resources:
            if r.id in excluded or (not r.repeat and r.id in snap.resources_done):
                continue
            if r.est_minutes > remaining and drafts:
                return focus, drafts  # keep syllabus order: stop at the first that doesn't fit
            drafts.append(Draft(title=r.title, kind="practice" if r.type == "practice" else "reading",
                                ref=r.id, track=track, est_minutes=r.est_minutes))
            remaining -= r.est_minutes
            if remaining <= 0:
                return focus, drafts
    return focus, drafts
