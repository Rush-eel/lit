import { expect, it } from 'vitest'
import type { Task } from '../api/types'
import { dayLabel, isPlanned, shiftView, summarizeDay, viewDays, viewStart, viewTitle, weeksOf } from './calendar'

let id = 0
const task = (o: Partial<Task>): Task => ({
  id: ++id, plan_id: 1, date: '2026-12-24', title: 't', kind: 'custom', ref: null, track: 'coding',
  est_minutes: 30, status: 'todo', completed_at: null, sort_order: 0, url: null, ...o,
})

it('summarises a day in order, drops skipped tasks and adds up its time', () => {
  const s = summarizeDay(
    [task({ sort_order: 2, track: 'probability' }), task({ sort_order: 1, status: 'done', est_minutes: 20 }), task({ status: 'skipped' })],
    4,
  )
  expect(s.shown.map((t) => [t.track, t.status])).toEqual([
    ['coding', 'done'],
    ['probability', 'todo'],
  ])
  expect(s).toMatchObject({ more: 0, planned: 1, done: 1, minutes: 50 })
})

it('caps the tasks shown and keeps room for the "+n more"', () => {
  const tasks = Array.from({ length: 6 }, (_, i) => task({ sort_order: i }))
  expect(summarizeDay(tasks, 4)).toMatchObject({ more: 3 })
  expect(summarizeDay(tasks, 4).shown).toHaveLength(3)
  expect(summarizeDay(tasks.slice(0, 4), 4)).toMatchObject({ more: 0 })
})

it('names a day for screen readers', () => {
  const s = summarizeDay([task({}), task({ status: 'done' })], 4)
  expect(dayLabel('Thursday, December 24', s)).toBe('Thursday, December 24, 1 planned, 1 done')
  expect(dayLabel('Friday, December 25', summarizeDay([], 4))).toBe('Friday, December 25, no tasks')
})

it('shows five weeks from a Monday, or whole weeks around a month', () => {
  expect(viewStart('weeks', '2026-12-25')).toBe('2026-12-21')
  expect(viewStart('month', '2026-12-25')).toBe('2026-12-01')
  const weeks = viewDays('weeks', '2026-12-21')
  expect(weeks).toHaveLength(35)
  expect([weeks[0], weeks.at(-1)]).toEqual(['2026-12-21', '2027-01-24'])
  const month = viewDays('month', '2026-12-01')
  expect([month[0], month.at(-1)]).toEqual(['2026-11-30', '2027-01-03'])
})

it('moves by the span of the view', () => {
  expect(shiftView('weeks', '2026-12-21', 1)).toBe('2027-01-25')
  expect(shiftView('weeks', '2026-12-21', -1)).toBe('2026-11-16')
  expect(shiftView('month', '2026-12-01', 1)).toBe('2027-01-01')
  expect(shiftView('month', '2026-12-01', -1)).toBe('2026-11-01')
})

it('titles a view by its months, with a year only when it differs', () => {
  expect(viewTitle('month', '2026-12-01', '2026')).toBe('December 2026')
  expect(viewTitle('weeks', '2026-12-21', '2026')).toBe('December – January 2027')
  expect(viewTitle('weeks', '2027-01-25', '2027')).toBe('January – February')
  expect(viewTitle('weeks', '2027-03-01', '2027')).toBe('March – April')
})

it('splits days into weeks and tells planned weeks from ones with only your own tasks', () => {
  const planned = task({ date: '2026-12-29' })
  const mine = task({ date: '2027-01-05', plan_id: null })
  const weeks = weeksOf(viewDays('weeks', '2026-12-28').slice(0, 14), [planned, mine])
  expect(weeks.map((w) => [w.monday, w.tasks.length])).toEqual([
    ['2026-12-28', 1],
    ['2027-01-04', 1],
  ])
  expect(weeks.map((w) => isPlanned(w.tasks))).toEqual([true, false])
})
