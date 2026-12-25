import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Progress } from '../api/types'
import { readBest } from '../lib/sprint'
import { fakeApi, makeTask, renderAt } from '../test/fakeApi'
import { Home } from './Home'
import { Play } from './Play'

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const progress: Progress = {
  solved: { All: 24, Easy: 21, Medium: 2, Hard: 1 },
  topics: [], solved_over_time: [], syllabus: [],
  activity: [{ date: '2026-12-20', submissions: 3 }, { date: '2026-12-21', submissions: 4 }],
  weekly_minutes: [{ week_start: '2026-12-21', planned: 120, done: 30, budget: null }],
}
const extra = { 'GET /api/progress': progress }

it('shows what is next, the year so far, and what is left before the challenge opens', async () => {
  fakeApi([makeTask({ id: 1, title: 'First up' }), makeTask({ id: 2, title: 'Second', sort_order: 1 })], extra)
  renderAt('/', '/', <Home />)
  expect(await screen.findByRole('heading', { name: 'First up' })).toBeInTheDocument()
  expect(screen.getByText('Finish 2 tasks to unlock')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Play' })).not.toBeInTheDocument()
  expect(screen.getByText('Submissions this week').nextElementSibling).toHaveTextContent('4')
  expect(screen.getByRole('heading', { name: 'Submissions, past year' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Weekly minutes' })).toBeInTheDocument()
})

it('opens the challenge once the day is done', async () => {
  fakeApi([makeTask({ status: 'done' })], extra)
  renderAt('/', '/', <Home />)
  expect(await screen.findByRole('link', { name: 'Play' })).toHaveAttribute('href', '/play')
})

it('says what to do when everything today was skipped', async () => {
  fakeApi([makeTask({ status: 'skipped' })], extra)
  renderAt('/', '/', <Home />)
  expect(await screen.findByText('Add a task and finish it to unlock')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'A free day' })).toBeInTheDocument()
})

it('keeps the game locked while there is work left, also from its own address', async () => {
  fakeApi([makeTask({})])
  renderAt('/play', '/play', <Play />)
  expect(await screen.findByText('Finish 1 task to unlock')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
})

it('counts right answers for a minute and remembers the best', async () => {
  fakeApi([makeTask({ status: 'done' })])
  renderAt('/play', '/play', <Play />)
  const start = await screen.findByRole('button', { name: 'Start' })
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0) // always "12 + 11"
  fireEvent.click(start)
  const field = () => screen.getByRole('textbox')
  // The first question was drawn before the round and is replaced when it starts.
  expect(screen.getByText('12 + 11')).toBeInTheDocument()
  fireEvent.change(field(), { target: { value: '2' } })
  expect(field()).toHaveValue('2')
  fireEvent.change(field(), { target: { value: '23' } })
  expect(field()).toHaveValue('')
  fireEvent.change(field(), { target: { value: '23' } })
  act(() => void vi.advanceTimersByTime(61_000))
  vi.useRealTimers()
  await waitFor(() => expect(screen.getByText(/2 right answers in 60 seconds. Your best is 2/)).toBeInTheDocument())
  expect(readBest()).toBe(2)
  expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument()
})
