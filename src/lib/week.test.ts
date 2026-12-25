import { expect, it } from 'vitest'
import type { Task } from '../api/types'
import { lastOrder, moveTo, splitReason, weekName, weekRange } from './week'

let id = 0
const task = (o: Partial<Task>): Task => ({
  id: ++id, plan_id: 1, date: '2026-12-24', title: 't', kind: 'custom', ref: null, track: 'coding',
  est_minutes: 30, status: 'todo', completed_at: null, sort_order: 0, url: null, ...o,
})

it('formats a week range within and across months and years', () => {
  expect(weekRange('2026-12-21')).toBe('Dec 21 – 27')
  expect(weekRange('2026-11-30')).toBe('Nov 30 – Dec 6')
  expect(weekRange('2026-12-28', '2026')).toBe('Dec 28 – Jan 3, 2027')
  expect(weekRange('2027-01-04', '2027')).toBe('Jan 4 – 10')
})

it('splits the topic name off a planner reason', () => {
  expect(splitReason('Binary search: 1/15 target solved · contest weight 5/5')).toEqual({
    name: 'Binary search',
    detail: '1/15 target solved · contest weight 5/5',
  })
  expect(splitReason('Just a reason')).toEqual({ name: 'Just a reason', detail: '' })
})

it('puts a moved task last on its new day', () => {
  const a = task({ date: '2026-12-25', sort_order: 0 })
  const b = task({ date: '2026-12-25', sort_order: 4 })
  const c = task({ date: '2026-12-24', sort_order: 9 })
  const tasks = [a, b, c]
  expect(lastOrder(tasks, '2026-12-26')).toBe(0)
  expect(moveTo(tasks, c, '2026-12-25')).toEqual({ id: c.id, date: '2026-12-25', sort_order: 5 })
  expect(moveTo(tasks, c, '2026-12-24')).toBeNull()
  // A task's own order doesn't count against it.
  expect(lastOrder(tasks, '2026-12-25', b.id)).toBe(1)
})

it('names weeks relative to this one', () => {
  expect(weekName('2026-12-21', '2026-12-21')).toBe('This week')
  expect(weekName('2026-12-28', '2026-12-21')).toBe('Next week')
  expect(weekName('2027-01-04', '2026-12-21')).toBe('In two weeks')
  expect(weekName('2027-01-11', '2026-12-21')).toBe('Jan 11 – 17, 2027')
})
