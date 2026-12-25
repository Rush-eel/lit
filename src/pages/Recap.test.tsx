import { screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Journey, Recap as RecapData } from '../api/types'
import { JourneyMap } from '../components/JourneyMap'
import { fakeApi, renderAt } from '../test/fakeApi'
import { Recap } from './Recap'

afterEach(() => vi.unstubAllGlobals())

const recap: RecapData = {
  week_start: '2026-12-14', over: true, tasks_done: 5, tasks_planned: 8, done: 150, planned: 240, active_days: 4,
  problems: [{ slug: 'two-sum', title: 'Two Sum', difficulty: 'Easy', url: 'https://leetcode.com/problems/two-sum/' }],
  grew: { id: 'cp-arrays-hashing', name: 'Arrays & hashing', track: 'coding', gain: 1, solved: 11, target: 25 },
  finished: [],
  next: { week_start: '2026-12-21', ready: true, past: false, minutes: 360, focus: [{ id: 'cp-stack', name: 'Stack', track: 'coding' }] },
}

it('sums the week up and points at the next one', async () => {
  fakeApi([], { 'GET /api/recap/2026-12-14': recap })
  renderAt('/recap/2026-12-14', '/recap/:monday', <Recap />)
  expect(await screen.findByRole('heading', { name: '1 new problem solved' })).toBeInTheDocument()
  expect(screen.getByText('1 more problem, now 11 of 25')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open that week' })).toHaveAttribute('href', '/week/2026-12-21')
})

it('is kind about a quiet week and offers to plan the next', async () => {
  fakeApi([], {
    'GET /api/recap/2026-12-14': {
      ...recap, tasks_done: 0, done: 0, problems: [], grew: null, next: { ...recap.next, ready: false, focus: [] },
    },
  })
  renderAt('/recap/2026-12-14', '/recap/:monday', <Recap />)
  expect(await screen.findByRole('heading', { name: /A quiet week/ })).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: /Plan it now/ })).toBeInTheDocument()
})

it('does not offer to plan a week that is over', async () => {
  fakeApi([], { 'GET /api/recap/2026-11-02': { ...recap, week_start: '2026-11-02', next: { week_start: '2026-11-09', ready: false, past: true, minutes: 0, focus: [] } } })
  renderAt('/recap/2026-11-02', '/recap/:monday', <Recap />)
  expect(await screen.findByText(/Week of November 9, no plan/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Plan it now/ })).not.toBeInTheDocument()
})

it('maps every week, with finished topics and a way into each recap', async () => {
  const journey: Journey = {
    contest_date: '2027-02-27',
    weeks: [
      { week_start: '2026-12-14', done: 150, planned: 240, tasks_done: 5, problems: 1, topics: [{ id: 'cp-stack', name: 'Stack', track: 'coding' }] },
      { week_start: '2026-12-21', done: 0, planned: 60, tasks_done: 0, problems: 0, topics: [] },
    ],
  }
  fakeApi([], { 'GET /api/journey': journey })
  renderAt('/', '/', <JourneyMap today="2026-12-24" />)
  const weeks = await screen.findByRole('list', { name: 'Weeks' })
  expect(within(weeks).getByRole('link', { name: 'Week of Dec 14: 5 tasks, 2h 30m. Finished Stack' })).toHaveAttribute(
    'href', '/recap/2026-12-14',
  )
  expect(within(weeks).getByRole('link', { name: 'This week: Just setting out' })).toBeInTheDocument()
  expect(screen.getByText('Contest, Feb 27')).toBeInTheDocument()
})
