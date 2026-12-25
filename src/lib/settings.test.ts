import { describe, expect, it } from 'vitest'
import type { Settings } from '../api/types'
import { changesPlan, importLines, phase2BeforeContest, toForm, toPayload, usernameChanged, validate } from './settings'

const base: Settings = {
  leetcode_username: 'ada',
  contest_date: '2027-03-01',
  phase2_start_date: '2027-03-02',
  weekly_hours: 6,
  study_days: [5, 1, 3],
  timezone: 'Europe/Berlin',
}

describe('settings form', () => {
  it('round-trips, showing a derived phase-2 date as blank', () => {
    const f = toForm(base, 'America/Denver')
    expect(f).toEqual({
      username: 'ada', contestDate: '2027-03-01', phase2Start: '', weeklyHours: '6',
      studyDays: [1, 3, 5], timezone: 'Europe/Berlin',
    })
    expect(toPayload(f)).toEqual({ ...base, phase2_start_date: null, study_days: [1, 3, 5] })
    expect(toForm({ ...base, phase2_start_date: '2027-04-01' }).phase2Start).toBe('2027-04-01')
  })

  it('prefills the browser timezone only before setup', () => {
    const fresh = { ...base, leetcode_username: null, timezone: 'UTC' }
    expect(toForm(fresh, 'Asia/Tokyo').timezone).toBe('Asia/Tokyo')
    expect(toForm({ ...fresh, leetcode_username: 'ada' }, 'Asia/Tokyo').timezone).toBe('UTC')
    expect(toForm({ ...fresh, timezone: 'Europe/Paris' }, 'Asia/Tokyo').timezone).toBe('Europe/Paris')
  })

  it('trims the username and blanks empty fields', () => {
    const p = toPayload({ ...toForm(base), username: '  ', contestDate: '', weeklyHours: '7.5' })
    expect(p.leetcode_username).toBeNull()
    expect(p.contest_date).toBeNull()
    expect(p.weekly_hours).toBe(7.5)
  })

  it('validates hours and days', () => {
    const f = toForm(base)
    expect(validate(f)).toEqual({})
    expect(validate({ ...f, weeklyHours: '0.4' }).weeklyHours).toBeDefined()
    expect(validate({ ...f, weeklyHours: '80.5' }).weeklyHours).toBeDefined()
    expect(validate({ ...f, weeklyHours: '' }).weeklyHours).toBeDefined()
    expect(validate({ ...f, weeklyHours: '0.5' })).toEqual({})
    expect(validate({ ...f, studyDays: [] }).studyDays).toBeDefined()
  })

  it('warns when phase 2 starts before the contest', () => {
    const f = toForm(base)
    expect(phase2BeforeContest({ ...f, phase2Start: '2027-02-01' })).toBe(true)
    expect(phase2BeforeContest({ ...f, phase2Start: '2027-03-01' })).toBe(false)
    expect(phase2BeforeContest({ ...f, phase2Start: '' })).toBe(false)
  })
})

describe('what a save changes', () => {
  it('notices plan inputs, not the username or timezone', () => {
    expect(changesPlan(base, { ...base, timezone: 'UTC', leetcode_username: 'bob' })).toBe(false)
    expect(changesPlan(base, { ...base, phase2_start_date: null })).toBe(false) // same derived date
    expect(changesPlan(base, { ...base, weekly_hours: 8 })).toBe(true)
    expect(changesPlan(base, { ...base, study_days: [1, 3] })).toBe(true)
    expect(changesPlan(base, { ...base, contest_date: '2027-03-08', phase2_start_date: null })).toBe(true)
    expect(changesPlan(base, { ...base, phase2_start_date: '2027-05-01' })).toBe(true)
  })

  it('notices a new username', () => {
    expect(usernameChanged(base, { ...base, leetcode_username: 'bob' })).toBe(true)
    expect(usernameChanged(base, base)).toBe(false)
    expect(usernameChanged(base, { ...base, leetcode_username: null })).toBe(false)
  })
})

it('splits import lines', () => {
  expect(importLines(' two-sum \n\n https://leetcode.com/problems/3sum/\r\n')).toEqual([
    'two-sum',
    'https://leetcode.com/problems/3sum/',
  ])
})
