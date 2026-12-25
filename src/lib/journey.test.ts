import { expect, it } from 'vitest'
import { duneHeight, recapWeek, weeksAhead } from './journey'

it('offers the recap on Sunday and the day after', () => {
  expect(recapWeek('2026-12-27')).toBe('2026-12-21')
  expect(recapWeek('2026-12-28')).toBe('2026-12-21')
  expect(recapWeek('2026-12-26')).toBeUndefined()
})

it('shows the weeks up to the contest, within limits', () => {
  expect(weeksAhead('2026-12-25', null)).toHaveLength(5)
  const toContest = weeksAhead('2026-12-25', '2027-02-27')
  expect([toContest[0], toContest.at(-1)]).toEqual(['2026-12-28', '2027-02-22'])
  expect(weeksAhead('2026-12-25', '2028-01-01')).toHaveLength(12)
  expect(weeksAhead('2026-12-25', '2026-12-26')).toHaveLength(5)
})

it('grows dunes with study time and leaves a quiet week flat', () => {
  expect(duneHeight(0)).toBe(0)
  expect(duneHeight(360)).toBeGreaterThan(duneHeight(60))
  expect(duneHeight(6000)).toBeLessThanOrEqual(155)
})
