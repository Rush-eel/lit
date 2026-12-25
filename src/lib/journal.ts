import type { Entry, EntryBody, JournalProblem, Outcome, Task } from '../api/types'
import { addDays, formatDate } from './dates'

export const OUTCOMES: { id: Outcome; label: string; past: string }[] = [
  { id: 'solved', label: 'On my own', past: 'Solved on your own' },
  { id: 'hint', label: 'With a hint', past: 'Needed a hint' },
  { id: 'stuck', label: 'Got stuck', past: 'Got stuck' },
]
export const outcomePast = (o: Outcome) => OUTCOMES.find((x) => x.id === o)!.past

export const emptyEntry = (date: string): EntryBody => ({
  date, outcome: 'solved', tries: 1, minutes: null, struggle: '', improve: '', idea: '',
})

/** An entry without its id, ready to send. */
export const bodyOf = ({ date, outcome, tries, minutes, struggle, improve, idea }: Entry): EntryBody => ({
  date, outcome, tries, minutes, struggle, improve, idea,
})

export const totalTries = (p: Pick<JournalProblem, 'attempts'>) => p.attempts.reduce((n, a) => n + a.tries, 0)
export const isDue = (p: Pick<JournalProblem, 'next_review'>, today: string) => p.next_review <= today
export const isReview = (t: Pick<Task, 'kind' | 'title' | 'ref'>) =>
  t.kind === 'lc_problem' && !!t.ref && t.title.startsWith('Review: ')

/** When a review is due, as you'd say it. */
export function dueText(date: string, today: string): string {
  if (date <= today) return 'Review now'
  if (date === addDays(today, 1)) return 'Review tomorrow'
  const sameYear = date.slice(0, 4) === today.slice(0, 4)
  return `Review ${formatDate(date, { month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' })}`
}
