import type { Task, TrackId } from '../api/types'
import { byOrder } from './tasks'

export interface Dot {
  id: number
  track: TrackId | null
  done: boolean
}

export interface DaySummary {
  dots: Dot[]
  /** Tasks beyond the cap. */
  more: number
  planned: number
  done: number
}

/** A day's tasks as dots, in day order, capped. Skipped tasks are left out. */
export function summarizeDay(tasks: Task[], cap: number): DaySummary {
  const shown = tasks.filter((t) => t.status !== 'skipped').sort(byOrder)
  const done = shown.filter((t) => t.status === 'done').length
  const visible = shown.length > cap ? cap - 1 : shown.length
  return {
    dots: shown.slice(0, visible).map((t) => ({ id: t.id, track: t.track, done: t.status === 'done' })),
    more: shown.length - visible,
    planned: shown.length - done,
    done,
  }
}

/** Submission count to a shade from 0 (none) to 4, relative to the busiest day. */
export function activityLevel(submissions: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (submissions <= 0 || max <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((submissions / max) * 4))) as 1 | 2 | 3 | 4
}

/** Accessible name for a day cell. */
export function dayLabel(dateText: string, s: DaySummary, submissions: number): string {
  const parts = [dateText]
  if (!s.planned && !s.done) parts.push('no tasks')
  else {
    if (s.planned) parts.push(`${s.planned} planned`)
    if (s.done) parts.push(`${s.done} done`)
  }
  if (submissions) parts.push(`${submissions} LeetCode submission${submissions === 1 ? '' : 's'}`)
  return parts.join(', ')
}

/**
 * The submission count that gets the darkest shade: the 90th percentile of active days,
 * so one unusually busy day doesn't wash out the rest.
 */
export function activityScale(counts: number[]): number {
  const active = counts.filter((n) => n > 0).sort((a, b) => a - b)
  if (!active.length) return 0
  return active[Math.min(active.length - 1, Math.floor(active.length * 0.9))] ?? 0
}
