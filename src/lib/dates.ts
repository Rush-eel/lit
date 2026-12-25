/** Calendar-date helpers on YYYY-MM-DD strings. UTC maths, so no timezone can shift a day. */
const DAY = 86_400_000

const parse = (iso: string) => new Date(`${iso}T00:00:00Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)

export const addDays = (date: string, n: number) => iso(new Date(parse(date).getTime() + n * DAY))

/** ISO weekday: Monday 1 to Sunday 7. */
export const isoWeekday = (date: string) => parse(date).getUTCDay() || 7

export const weekStart = (date: string) => addDays(date, 1 - isoWeekday(date))

export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i))

export const monthStart = (date: string) => `${date.slice(0, 7)}-01`

export function addMonths(date: string, n: number): string {
  const d = parse(monthStart(date))
  d.setUTCMonth(d.getUTCMonth() + n)
  return iso(d)
}

/** Whole Monday-first weeks covering the month. */
export function monthGrid(date: string): string[] {
  const first = weekStart(monthStart(date))
  const last = addDays(addMonths(date, 1), -1)
  const days: string[] = []
  for (let d = first; d <= last || days.length % 7 !== 0; d = addDays(d, 1)) days.push(d)
  return days
}

export const formatDate = (date: string, opts: Intl.DateTimeFormatOptions) =>
  parse(date).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })

/** Naive-UTC datetime from the API, as "3 hours ago". */
export function timeAgo(naiveUtc: string, now = Date.now()): string {
  const mins = Math.round((now - new Date(`${naiveUtc.replace(/Z$/, '')}Z`).getTime()) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? '' : 's'} ago`
}

export function formatMinutes(mins: number): string {
  const total = Math.round(mins)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (!h) return `${m}m`
  return m ? `${h}h ${m}m` : `${h}h`
}
