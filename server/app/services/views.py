from ..content import Content, split_ref
from ..models import Task
from ..planner import PRACTICE_REF


def task_url(task: Task, content: Content) -> str | None:
    if task.kind == "lc_problem" and task.ref:
        return f"https://leetcode.com/problems/{task.ref}/"
    if task.ref == PRACTICE_REF:
        return "https://leetcode.com/contest/"
    if task.ref and (resource := content.resource(split_ref(task.ref)[0])):
        return resource.url
    return None


def task_view(task: Task, content: Content) -> dict:
    return {
        "id": task.id, "plan_id": task.plan_id, "date": task.date, "title": task.title,
        "kind": task.kind, "ref": task.ref, "track": task.track,
        "est_minutes": task.est_minutes, "status": task.status,
        "completed_at": task.completed_at, "sort_order": task.sort_order,
        "url": task_url(task, content),
    }
