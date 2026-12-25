import { describe, expect, it } from 'vitest'
import { buildHeatmap, heatLevel, niceTicks } from './charts'

describe('niceTicks', () => {
  it('steps in 1, 2 or 5 and covers the max', () => {
    expect(niceTicks(10)).toEqual([0, 5, 10])
    expect(niceTicks(23)).toEqual([0, 10, 20, 30])
    expect(niceTicks(420)).toEqual([0, 200, 400, 600])
    expect(niceTicks(3)).toEqual([0, 1, 2, 3])
    expect(niceTicks(0)).toEqual([0, 1])
  })
})

describe('buildHeatmap', () => {
  const today = '2026-12-24' // a Thursday
  const map = buildHeatmap(
    [
      { date: '2026-12-24', submissions: 4 },
      { date: '2026-12-01', submissions: 2 },
      { date: '2025-01-01', submissions: 99 }, // before the first week: ignored
    ],
    today,
  )

  it('makes 53 Monday-first weeks ending in the current one', () => {
    expect(map.weeks).toHaveLength(53)
    expect(map.weeks.every((w) => w.length === 7)).toBe(true)
    expect(map.weeks[0]?.[0]?.date).toBe('2025-12-22')
    const last = map.weeks.at(-1)!
    expect(last[0]?.date).toBe('2026-12-21')
    expect(last[3]).toEqual({ date: today, count: 4 })
    expect(last.slice(4)).toEqual([null, null, null])
  })

  it('fills missing days with 0 and sums what it shows', () => {
    expect(map.weeks[2]?.[2]).toEqual({ date: '2026-01-07', count: 0 })
    expect(map.total).toBe(6)
    expect(map.max).toBe(4)
    expect(map.activeDays).toBe(2)
  })

  it('labels each month at the week holding its 1st', () => {
    expect(map.months[0]).toEqual({ index: 1, label: 'Jan' })
    expect(map.months.at(-1)?.label).toBe('Dec')
    expect(map.months).toHaveLength(12)
    const dec = map.months.at(-1)!
    expect(map.weeks[dec.index]!.some((c) => c?.date === '2026-12-01')).toBe(true)
  })
})

it('shades counts in four bands', () => {
  expect([0, 1, 2, 3, 4, 8].map((c) => heatLevel(c, 8))).toEqual([0, 1, 1, 2, 2, 4])
  expect(heatLevel(1, 1)).toBe(4)
  expect(heatLevel(0, 0)).toBe(0)
})
