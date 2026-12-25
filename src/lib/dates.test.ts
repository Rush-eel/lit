import { describe, expect, it } from 'vitest'
import { addDays, addMonths, formatMinutes, isoWeekday, monthGrid, timeAgo, weekStart } from './dates'

describe('dates', () => {
  it('finds Monday, including from a Sunday and across a year', () => {
    expect(weekStart('2026-12-24')).toBe('2026-12-21')
    expect(weekStart('2026-12-27')).toBe('2026-12-21')
    expect(weekStart('2027-01-01')).toBe('2026-12-28')
    expect(isoWeekday('2026-12-27')).toBe(7)
  })
  it('steps over month ends and DST changes', () => {
    expect(addDays('2027-03-14', 1)).toBe('2027-03-15')
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(addMonths('2026-12-31', 1)).toBe('2027-01-01')
    expect(addMonths('2027-01-31', -1)).toBe('2026-12-01')
  })
  it('builds whole weeks for a month', () => {
    const grid = monthGrid('2026-12-24')
    expect(grid[0]).toBe('2026-11-30')
    expect(grid.at(-1)).toBe('2027-01-03')
    expect(monthGrid('2027-02-10')).toHaveLength(28)
  })
  it('formats durations and ages', () => {
    expect([0, 45, 60, 95].map(formatMinutes)).toEqual(['0m', '45m', '1h', '1h 35m'])
    const now = Date.parse('2026-12-24T12:00:00Z')
    expect(timeAgo('2026-12-24T11:59:50', now)).toBe('just now')
    expect(timeAgo('2026-12-24T11:00:00', now)).toBe('1 hour ago')
    expect(timeAgo('2026-12-21T12:00:00', now)).toBe('3 days ago')
  })
})
