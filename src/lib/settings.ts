import type { Settings } from '../api/types'
import { addDays } from './dates'

export interface SettingsForm {
  username: string
  contestDate: string
  /** Blank means the day after the contest. */
  phase2Start: string
  weeklyHours: string
  studyDays: number[]
  timezone: string
}

export type FormErrors = Partial<Record<keyof SettingsForm, string>>

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function toForm(s: Settings, browserZone?: string): SettingsForm {
  // The server fills a blank phase-2 date with the day after the contest; show that as blank again.
  const derived = s.contest_date && s.phase2_start_date === addDays(s.contest_date, 1)
  return {
    username: s.leetcode_username ?? '',
    contestDate: s.contest_date ?? '',
    phase2Start: derived ? '' : (s.phase2_start_date ?? ''),
    weeklyHours: String(s.weekly_hours),
    studyDays: [...s.study_days].sort((a, b) => a - b),
    timezone: !s.leetcode_username && s.timezone === 'UTC' && browserZone ? browserZone : s.timezone,
  }
}

export function validate(f: SettingsForm): FormErrors {
  const errors: FormErrors = {}
  const h = Number(f.weeklyHours)
  if (f.weeklyHours.trim() === '' || !Number.isFinite(h) || h < 0.5 || h > 80)
    errors.weeklyHours = 'Enter between 0.5 and 80 hours.'
  if (!f.studyDays.length) errors.studyDays = 'Pick at least one study day.'
  if (!f.timezone) errors.timezone = 'Pick a timezone.'
  return errors
}

export function toPayload(f: SettingsForm): Settings {
  return {
    leetcode_username: f.username.trim() || null,
    contest_date: f.contestDate || null,
    phase2_start_date: f.phase2Start || null,
    weekly_hours: Number(f.weeklyHours),
    study_days: [...new Set(f.studyDays)].sort((a, b) => a - b),
    timezone: f.timezone,
  }
}

/** A phase-2 start before the contest is allowed, but probably a mistake. */
export const phase2BeforeContest = (f: SettingsForm) =>
  !!f.contestDate && !!f.phase2Start && f.phase2Start < f.contestDate

const effectivePhase2 = (s: Settings) =>
  s.phase2_start_date ?? (s.contest_date ? addDays(s.contest_date, 1) : null)

/** Whether a save changes anything the weekly plan is built from. */
export function changesPlan(before: Settings, after: Settings): boolean {
  return (
    before.weekly_hours !== after.weekly_hours ||
    before.study_days.join() !== after.study_days.join() ||
    before.contest_date !== after.contest_date ||
    effectivePhase2(before) !== effectivePhase2(after)
  )
}

export const usernameChanged = (before: Settings, after: Settings) =>
  !!after.leetcode_username && after.leetcode_username !== before.leetcode_username

export const MAX_IMPORT_LINES = 2000

/** Non-blank, trimmed lines of the import box. */
export const importLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
