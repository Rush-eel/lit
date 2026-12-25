import { expect, it } from 'vitest'
import type { Task } from '../api/types'
import { groupByDate, minutesByTrack, totals } from './tasks'

let id = 0
const task = (o: Partial<Task>): Task => ({
  id: ++id, plan_id: 1, date: '2026-12-24', title: 't', kind: 'custom', ref: null, track: 'coding',
  est_minutes: 30, status: 'todo', completed_at: null, sort_order: 0, url: null, ...o,
})

it('groups by date in sort order', () => {
  const groups = groupByDate([task({ title: 'b', sort_order: 2 }), task({ title: 'a', sort_order: 1 }), task({ date: '2026-12-25' })])
  expect(groups.get('2026-12-24')?.map((t) => t.title)).toEqual(['a', 'b'])
  expect(groups.size).toBe(2)
})

it('sums minutes per track and ignores skipped tasks', () => {
  const tasks = [task({ status: 'done' }), task({}), task({ status: 'skipped' }), task({ track: null, est_minutes: 15 })]
  expect(minutesByTrack(tasks)).toEqual([
    { track: 'coding', planned: 60, done: 30 },
    { track: null, planned: 15, done: 0 },
  ])
  expect(totals(tasks)).toEqual({ planned: 75, done: 30 })
})
