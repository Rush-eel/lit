import { formatDate } from '../lib/dates'
import type { Mistake, Sat, SatScore, SatTask, Section, Why } from './api'

export const SECTIONS: Record<Section | 'both', { name: string; color: string }> = {
  math: { name: 'Math', color: 'var(--t-coding)' },
  rw: { name: 'Reading and writing', color: 'var(--t-probability)' },
  both: { name: 'Both sections', color: 'var(--muted)' },
}

export const WHYS: { id: Why; label: string }[] = [
  { id: 'concept', label: 'Didn’t know how' },
  { id: 'careless', label: 'Careless slip' },
  { id: 'misread', label: 'Misread it' },
  { id: 'time', label: 'Ran out of time' },
]

export const total = (s: { rw: number; math: number }) => s.rw + s.math

export const short = (date: string) => formatDate(date, { month: 'short', day: 'numeric' })

export const daysTo = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

export const latest = (sat: Sat): SatScore | undefined => sat.tests.at(-1)

export const isDue = (m: Mistake, today: string) => m.due !== null && m.due <= today

/** Where a task without an outside link is done. */
export function pageFor(task: SatTask): string | null {
  if (!task.page) return null
  if (task.page === 'mistakes') return '/sat/mistakes'
  return task.page === 'missed' ? '/sat/math?show=missed' : `/sat/math?group=${task.page}`
}

/** What costs the most points, worst first. Fixed mistakes don't count. */
export function worst<K extends 'skill' | 'why'>(mistakes: Mistake[], key: K): { value: Mistake[K]; count: number; section: Section }[] {
  const seen = new Map<Mistake[K], { value: Mistake[K]; count: number; section: Section }>()
  for (const m of mistakes) {
    if (m.due === null) continue
    const row = seen.get(m[key]) ?? { value: m[key], count: 0, section: m.section }
    seen.set(m[key], { ...row, count: row.count + 1 })
  }
  return [...seen.values()].sort((a, b) => b.count - a.count)
}
