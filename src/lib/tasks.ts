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

/** The daily challenge opens once today's list is finished, and on days with no list. */
export const challengeOpen = (tasks: Pick<Task, 'status'>[]) =>
  tasks.every((t) => t.status !== 'todo') && (tasks.length === 0 || tasks.some((t) => t.status === 'done'))
