import type { Task, TrackId } from '../api/types'

export const byOrder = (a: Task, b: Task) => a.sort_order - b.sort_order || a.id - b.id

export function groupByDate(tasks: Task[]): Map<string, Task[]> {
  const out = new Map<string, Task[]>()
  for (const t of [...tasks].sort(byOrder)) out.set(t.date, [...(out.get(t.date) ?? []), t])
  return out
}

export interface TrackMinutes {
  track: TrackId | null
  planned: number
  done: number
}

/** Minutes per track, in first-seen order. Skipped tasks don't count. */
export function minutesByTrack(tasks: Task[]): TrackMinutes[] {
  const out = new Map<TrackId | null, TrackMinutes>()
  for (const t of tasks) {
    if (t.status === 'skipped') continue
    const row = out.get(t.track) ?? { track: t.track, planned: 0, done: 0 }
    row.planned += t.est_minutes
    if (t.status === 'done') row.done += t.est_minutes
    out.set(t.track, row)
  }
  return [...out.values()]
}

export function totals(tasks: Task[]) {
  return minutesByTrack(tasks).reduce(
    (a, r) => ({ planned: a.planned + r.planned, done: a.done + r.done }),
    { planned: 0, done: 0 },
  )
}

/**
 * The daily challenge opens once today's list is finished, with at least one task done.
 * With a plan, a day that has nothing on it is a day off, and the challenge is open.
 */
export const challengeOpen = (tasks: Pick<Task, 'status'>[], hasPlan: boolean) =>
  tasks.length === 0 ? hasPlan : tasks.every((t) => t.status !== 'todo') && tasks.some((t) => t.status === 'done')

/** What still has to happen before it opens. */
export function challengeNeeds(tasks: Pick<Task, 'status'>[]): string {
  const left = tasks.filter((t) => t.status === 'todo').length
  if (left === 0) return 'Add a task and finish it to unlock'
  return `Finish ${left} ${left === 1 ? 'task' : 'tasks'} to unlock`
}
