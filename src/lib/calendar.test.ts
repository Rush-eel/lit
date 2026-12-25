import { expect, it } from 'vitest'
import type { Task } from '../api/types'
import { activityLevel, activityScale, dayLabel, summarizeDay } from './calendar'

let id = 0
const task = (o: Partial<Task>): Task => ({
  id: ++id, plan_id: 1, date: '2026-12-24', title: 't', kind: 'custom', ref: null, track: 'coding',
  est_minutes: 30, status: 'todo', completed_at: null, sort_order: 0, url: null, ...o,
})

it('summarises a day as ordered dots and drops skipped tasks', () => {
  const s = summarizeDay(
    [task({ sort_order: 2, track: 'probability' }), task({ sort_order: 1, status: 'done' }), task({ status: 'skipped' })],
    4,
  )
  expect(s.dots.map((d) => [d.track, d.done])).toEqual([
    ['coding', true],
    ['probability', false],
  ])
  expect(s).toMatchObject({ more: 0, planned: 1, done: 1 })
})

it('caps dots and keeps room for the "+n"', () => {
  const tasks = Array.from({ length: 6 }, (_, i) => task({ sort_order: i }))
  expect(summarizeDay(tasks, 4)).toMatchObject({ more: 3 })
  expect(summarizeDay(tasks, 4).dots).toHaveLength(3)
  expect(summarizeDay(tasks.slice(0, 4), 4)).toMatchObject({ more: 0 })
})

it('shades activity relative to the busiest day', () => {
  expect([0, 1, 3, 5, 8, 12].map((n) => activityLevel(n, 8))).toEqual([0, 1, 2, 3, 4, 4])
  expect(activityLevel(3, 0)).toBe(0)
})

it('names a day for screen readers', () => {
  const s = summarizeDay([task({}), task({ status: 'done' })], 4)
  expect(dayLabel('Thursday, December 24', s, 3)).toBe('Thursday, December 24, 1 planned, 1 done, 3 LeetCode submissions')
  expect(dayLabel('Friday, December 25', summarizeDay([], 4), 0)).toBe('Friday, December 25, no tasks')
})

it('scales shading to the 90th percentile of active days', () => {
  expect(activityScale([])).toBe(0)
  expect(activityScale([0, 0, 3])).toBe(3)
  expect(activityScale([1, 2, 3, 4, 5])).toBe(5)
  expect(activityScale([...Array(20).fill(2), 50])).toBe(2)
})
