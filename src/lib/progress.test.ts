import { expect, it } from 'vitest'
import { defaultSeriesTopic, sortTopicBars, topicSeries, type TopicBar } from './progress'
import { hours, prettySlug, problemUrl, topicProgress, defaultOpenTopic } from './roadmap'
import type { Resource, RoadmapTopic } from '../api/types'

const bar = (id: string, importance: number, solved: number, target: number): TopicBar => ({
  id, name: id, solved, target, importance, unlocked: true,
})

it('sorts topics by contest weight, then by how far below target', () => {
  const sorted = sortTopicBars([bar('a', 3, 1, 10), bar('b', 5, 9, 10), bar('c', 5, 0, 10), bar('d', 3, 5, 10)])
  expect(sorted.map((t) => t.id)).toEqual(['c', 'b', 'a', 'd'])
  // Over target counts as no shortfall, not negative.
  expect(sortTopicBars([bar('x', 1, 30, 10), bar('y', 1, 10, 10)]).map((t) => t.id)).toEqual(['x', 'y'])
})

it('picks the topic with the most solved for the line chart', () => {
  const series = [
    { date: '2026-12-01', topics: { a: 5, b: 1 } },
    { date: '2026-12-02', topics: { a: 5, b: 7 } },
  ]
  expect(defaultSeriesTopic(series, [bar('a', 1, 0, 1), bar('b', 1, 0, 1)])).toBe('b')
  expect(defaultSeriesTopic([], [bar('a', 1, 0, 1)])).toBe('a')
  expect(topicSeries(series, 'b')).toEqual([
    { date: '2026-12-01', value: 1 },
    { date: '2026-12-02', value: 7 },
  ])
})

const res = (o: Partial<Resource>): Resource => ({
  id: 'r', type: 'book', title: 't', ref: '', url: null, est_minutes: 30, repeat: false, done: false, ...o,
})
const topic = (o: Partial<RoadmapTopic>): RoadmapTopic => ({
  id: 't', name: 't', order: 1, est_hours: 4, status: 'not_started', confidence: null, done: false,
  locked: false, missing_prereqs: [], resources: [], ...o,
})

it('measures topic progress', () => {
  expect(topicProgress(topic({ solved: 4, target: 25 }))).toEqual({ done: 4, total: 25 })
  const quant = topic({ resources: [res({ done: true }), res({}), res({ repeat: true })] })
  expect(topicProgress(quant)).toEqual({ done: 1, total: 2 })
})

it('opens the first in-progress topic, else the next unlocked one', () => {
  const ts = [
    topic({ id: 'a', status: 'done', done: true }),
    topic({ id: 'b', locked: true }),
    topic({ id: 'c' }),
    topic({ id: 'd', status: 'in_progress' }),
  ]
  expect(defaultOpenTopic(ts)).toBe('d')
  expect(defaultOpenTopic(ts.slice(0, 3))).toBe('c')
  expect(defaultOpenTopic(ts.slice(0, 2))).toBeUndefined()
})

it('prettifies LeetCode slugs', () => {
  expect(prettySlug('two-sum-ii-input-array-is-sorted')).toBe('Two Sum II Input Array Is Sorted')
  expect(prettySlug('best-time-to-buy-and-sell-stock')).toBe('Best Time to Buy and Sell Stock')
  expect(prettySlug('3sum')).toBe('3sum')
  expect(problemUrl('two-sum')).toBe('https://leetcode.com/problems/two-sum/')
  expect([4, 2.5].map(hours)).toEqual(['4h', '2.5h'])
})
