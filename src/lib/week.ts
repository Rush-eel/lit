import type { Task } from '../api/types'
import { addDays, formatDate } from './dates'

/** "Dec 21 – 27", or "Dec 28 – Jan 3" across a month, with the year when it isn't `currentYear`. */
export function weekRange(monday: string, currentYear?: string): string {
  const sunday = addDays(monday, 6)
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7)
  const start = formatDate(monday, { month: 'short', day: 'numeric' })
  const end = formatDate(sunday, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })
  const year = sunday.slice(0, 4)
  return `${start} – ${end}${currentYear && year !== currentYear ? `, ${year}` : ''}`
}

/** Planner reasons start with the topic name ("Binary search: 1/15 target solved · …"). */
export function splitReason(reason: string): { name: string; detail: string } {
  const i = reason.indexOf(': ')
  if (i <= 0) return { name: reason, detail: '' }
  return { name: reason.slice(0, i), detail: reason.slice(i + 2) }
}

/** The sort_order that puts a task last on `date` (ignoring the task itself). */
export function lastOrder(tasks: Task[], date: string, exceptId?: number): number {
  let max = -1
  for (const t of tasks) if (t.date === date && t.id !== exceptId) max = Math.max(max, t.sort_order)
  return max + 1
}

/** The patch that moves a task to the end of another day, or null when it is already there. */
export function moveTo(tasks: Task[], task: Task, date: string) {
  if (task.date === date) return null
  return { id: task.id, date, sort_order: lastOrder(tasks, date, task.id) }
}

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

/** "This week", "Next week", "In two weeks", or the range for any other week. */
export function weekName(monday: string, thisWeek: string): string {
  const n = Math.round((Date.parse(monday) - Date.parse(thisWeek)) / (7 * 86_400_000))
  return ['This week', 'Next week', 'In two weeks'][n] ?? weekRange(monday, thisWeek.slice(0, 4))
}
