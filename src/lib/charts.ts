import { addDays, formatDate, weekStart } from './dates'

/** Round tick values from 0 that cover `max`: steps of 1, 2 or 5 times a power of ten. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1]
  const raw = max / count
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow)
  const ticks: number[] = []
  for (let v = 0; v < max + step; v += step) {
    ticks.push(Number(v.toPrecision(12)))
    if (v >= max) break
  }
  return ticks
}

export interface HeatCell {
  date: string
  count: number
}

export interface Heatmap {
  /** Monday-first columns of seven days. Days after `today` are `null`. */
  weeks: (HeatCell | null)[][]
  /** Column index where each month's label goes. */
  months: { index: number; label: string }[]
  max: number
  total: number
  activeDays: number
}

/**
 * A year of daily counts ending on `today`, as whole Monday-first weeks.
 * Days missing from `activity` count as 0.
 */
export function buildHeatmap(activity: { date: string; submissions: number }[], today: string, weeks = 53): Heatmap {
  const counts = new Map(activity.map((a) => [a.date, a.submissions]))
  const first = addDays(weekStart(today), -7 * (weeks - 1))
  const cols: (HeatCell | null)[][] = []
  const months: Heatmap['months'] = []
  let max = 0
  let total = 0
  let activeDays = 0
  for (let w = 0; w < weeks; w++) {
    const col: (HeatCell | null)[] = []
    for (let d = 0; d < 7; d++) {
      const date = addDays(first, w * 7 + d)
      if (date > today) {
        col.push(null)
        continue
      }
      const count = counts.get(date) ?? 0
      max = Math.max(max, count)
      total += count
      if (count) activeDays++
      col.push({ date, count })
      // Label a month at the column holding its 1st, unless that's too close to the previous label.
      if (date.endsWith('-01') && (months.length === 0 || w - months[months.length - 1]!.index >= 3))
        months.push({ index: w, label: formatDate(date, { month: 'short' }) })
    }
    cols.push(col)
  }
  return { weeks: cols, months, max, total, activeDays }
}

/** Shade level 0-4 for a count: 0 is none, then four equal bands up to the year's max. */
export function heatLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)))
}
