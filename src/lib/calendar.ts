import type { Task } from '../api/types'
import { addDays, addMonths, formatDate, monthGrid, weekStart } from './dates'
import { byOrder, totals } from './tasks'

export type CalendarView = 'weeks' | 'month'

/** How many weeks the "Next 5 weeks" view shows. */
export const WEEKS_SHOWN = 5

export interface DaySummary {
  /** The first tasks of the day, in order, capped. */
  shown: Task[]
  /** Tasks beyond the cap. */
  more: number
  /** Unfinished tasks. */
  planned: number
  done: number
  minutes: number
}

/** A day's tasks for a calendar cell, in day order, capped. Skipped tasks are left out. */
export function summarizeDay(tasks: Task[], cap: number): DaySummary {
  const all = tasks.filter((t) => t.status !== 'skipped').sort(byOrder)
  const done = all.filter((t) => t.status === 'done').length
  const visible = all.length > cap ? cap - 1 : all.length
  return {
    shown: all.slice(0, visible),
    more: all.length - visible,
    planned: all.length - done,
    done,
    minutes: totals(all).planned,
  }
}

/** Accessible name for a day cell. */
export function dayLabel(dateText: string, s: DaySummary): string {
  const parts = [dateText]
  if (!s.planned && !s.done) parts.push('no tasks')
  else {
    if (s.planned) parts.push(`${s.planned} planned`)
    if (s.done) parts.push(`${s.done} done`)
  }
  return parts.join(', ')
}

/**
 * The first day a view starts from, given any day in it: the Monday of its week for "weeks",
 * the 1st of its month for "month".
 */
export function viewStart(view: CalendarView, date: string): string {
  return view === 'weeks' ? weekStart(date) : `${date.slice(0, 7)}-01`
}

/** Every day shown, Monday first, in whole weeks. */
export function viewDays(view: CalendarView, start: string): string[] {
  if (view === 'month') return monthGrid(start)
  return Array.from({ length: WEEKS_SHOWN * 7 }, (_, i) => addDays(start, i))
}

/** The start of the previous (-1) or next (1) span: five weeks, or a month. */
export function shiftView(view: CalendarView, start: string, step: number): string {
  return view === 'weeks' ? addDays(start, step * WEEKS_SHOWN * 7) : addMonths(start, step)
}

/** "December 2026" for a month; "December – January 2027" for five weeks, with a year only when it isn't `year`. */
export function viewTitle(view: CalendarView, start: string, year: string): string {
  if (view === 'month') return formatDate(start, { month: 'long', year: 'numeric' })
  const end = addDays(start, WEEKS_SHOWN * 7 - 1)
  const month = (d: string) =>
    formatDate(d, d.slice(0, 4) === year ? { month: 'long' } : { month: 'long', year: 'numeric' })
  const first = start.slice(0, 4) === end.slice(0, 4) ? formatDate(start, { month: 'long' }) : month(start)
  return `${first} – ${month(end)}`
}

/** The Mondays of `days`, each with its tasks. */
export function weeksOf(days: string[], tasks: Task[]): { monday: string; tasks: Task[] }[] {
  const mondays = [...new Set(days.map(weekStart))]
  return mondays.map((monday) => {
    const sunday = addDays(monday, 6)
    return { monday, tasks: tasks.filter((t) => t.date >= monday && t.date <= sunday) }
  })
}

/** A week counts as planned once the planner has put a task in it; tasks you added don't. */
export const isPlanned = (tasks: Task[]) => tasks.some((t) => t.plan_id !== null)
