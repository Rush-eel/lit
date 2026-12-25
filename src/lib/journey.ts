import type { JourneyWeek } from '../api/types'
import { addDays, isoWeekday, weekStart } from './dates'

/** Pixels per week on the map, and its height. */
export const STRETCH = 208
export const MAP_HEIGHT = 340
const MIN_AHEAD = 5
const MAX_AHEAD = 12

/** Height of the walking path at x, from the bottom. One curve for the whole map, so weeks join up. */
export const pathHeight = (x: number) => 92 + 15 * Math.sin(x / 85) + 7 * Math.sin(x / 41 + 1)

/** Height of a week's dune: taller for more study, levelling off so one huge week doesn't flatten the rest. */
export const duneHeight = (minutes: number) => (minutes > 0 ? 30 + 125 * (1 - Math.exp(-minutes / 240)) : 0)

/** Weeks still to walk: up to the contest when one is set and near enough. */
export function weeksAhead(today: string, contest: string | null): string[] {
  const next = addDays(weekStart(today), 7)
  let n = MIN_AHEAD
  if (contest && contest >= next) {
    const until = Math.round((Date.parse(weekStart(contest)) - Date.parse(next)) / (7 * 86_400_000)) + 1
    n = Math.min(MAX_AHEAD, Math.max(MIN_AHEAD, until))
  }
  return Array.from({ length: n }, (_, i) => addDays(next, i * 7))
}

/** Which week's recap to offer on Today: this one on Sunday, the last one on Monday. */
export function recapWeek(today: string): string | undefined {
  const day = isoWeekday(today)
  if (day === 7) return weekStart(today)
  if (day === 1) return addDays(today, -7)
}

/** How far through this week's work the traveller is, 0 to 1. */
export const weekShare = (w: Pick<JourneyWeek, 'done' | 'planned'>) => (w.planned ? Math.min(1, w.done / w.planned) : 0)

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
