import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Progress as ProgressData, Roadmap as RoadmapData, Settings as SettingsData, Today } from '../api/types'
import { Progress } from './Progress'
import { Roadmap } from './Roadmap'
import { Settings } from './Settings'

type Handler = (init: RequestInit | undefined) => { status: number; body?: unknown }
let routes: Record<string, Handler>
const calls: { key: string; body: unknown }[] = []

beforeEach(() => {
  calls.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${url}`
      calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      const handler = routes[key]
      if (!handler) return new Response(JSON.stringify({ detail: `no mock for ${key}` }), { status: 500 })
      const { status, body } = handler(init)
      return new Response(body === undefined ? null : JSON.stringify(body), { status })
    }),
  )
})
afterEach(() => vi.unstubAllGlobals())

function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.pathname + l.search}</output>
}
const location = () => screen.getByTestId('where').textContent

function wrap(ui: ReactNode, at = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[at]}>
        {ui}
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const settings: SettingsData = {
  leetcode_username: 'ada',
  contest_date: null,
  phase2_start_date: null,
  weekly_hours: 6,
  study_days: [1, 2, 3, 4, 5],
  timezone: 'Europe/Berlin',
}
const today: Today = { date: '2026-12-24', phase: 'phase1', days_until_contest: null, streak: 0, tasks: [], last_sync: null }

it('shows "LeetCode user not found" beside the username field', async () => {
  routes = {
    'GET /api/settings': () => ({ status: 200, body: settings }),
    'GET /api/today': () => ({ status: 200, body: today }),
    'PUT /api/settings': () => ({ status: 422, body: { detail: 'LeetCode user not found' } }),
  }
  const user = userEvent.setup()
  wrap(<Settings />)
  const field = await screen.findByLabelText('LeetCode username')
  await user.clear(field)
  await user.type(field, 'nobody-here')
  await user.click(screen.getByRole('button', { name: 'Save' }))

  const error = await screen.findByText('LeetCode user not found')
  expect(field).toHaveAttribute('aria-invalid', 'true')
  expect(field.getAttribute('aria-describedby')).toContain(error.id)
  expect(calls.find((c) => c.key === 'PUT /api/settings')?.body).toMatchObject({ leetcode_username: 'nobody-here' })
})

const roadmap: RoadmapData = {
  tracks: [
    {
      id: 'probability',
      name: 'Probability',
      color: '#000',
      topics: [
        {
          id: 'prob-counting', name: 'Counting', order: 1, est_hours: 8, status: 'not_started', confidence: 3,
          done: false, locked: false, missing_prereqs: [],
          resources: [{ id: 'r1', type: 'book', title: 'Read ch. 1', ref: 'B&H ch. 1', url: null, est_minutes: 60, repeat: false, done: false }],
        },
        {
          id: 'prob-bayes', name: 'Bayes', order: 2, est_hours: 6, status: 'not_started', confidence: null,
          done: false, locked: true, missing_prereqs: ['Counting'], resources: [],
        },
      ],
    },
    {
      id: 'coding',
      name: 'Coding',
      color: '#000',
      topics: [
        {
          id: 'cp-arrays', name: 'Arrays', order: 1, est_hours: 5, status: 'in_progress', confidence: null,
          done: false, locked: false, missing_prereqs: [], resources: [],
          solved: 4, target: 10, importance: 5, problems: ['two-sum'],
        },
      ],
    },
  ],
}

/** jsdom has no media queries: say whether the screen is wide. */
const screenIs = (size: 'wide' | 'narrow') =>
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('min-width') && size === 'wide', addEventListener: () => {}, removeEventListener: () => {},
  }))

it('sends both status and confidence when the topic status changes', async () => {
  screenIs('wide')
  routes = {
    'GET /api/roadmap': () => ({ status: 200, body: roadmap }),
    'PUT /api/topics/prob-counting/progress': () => ({ status: 200, body: {} }),
  }
  const user = userEvent.setup()
  wrap(<Roadmap />, '/roadmap')
  // The first track and its first unlocked topic open by default; the locked one stays shut.
  expect(await screen.findByRole('tab', { name: /Probability/ })).toHaveAttribute('aria-selected', 'true')
  const counting = screen.getByRole('button', { name: /Counting/ })
  expect(counting).toHaveAttribute('aria-expanded', 'true')
  const bayes = screen.getByRole('button', { name: /Bayes/, expanded: false })
  // Bayes names Counting as a prerequisite, so Counting opens it up.
  const opens = screen.getByRole('heading', { name: 'Opens up next' }).parentElement!.nextElementSibling as HTMLElement
  expect(within(opens).getByRole('button', { name: /Bayes/ })).toBeInTheDocument()

  await user.click(screen.getByRole('radio', { name: 'In progress' }))
  await waitFor(() => expect(calls.some((c) => c.key === 'PUT /api/topics/prob-counting/progress')).toBe(true))
  expect(calls.find((c) => c.key === 'PUT /api/topics/prob-counting/progress')?.body).toEqual({
    status: 'in_progress',
    confidence: 3,
  })

  await user.click(screen.getByRole('radio', { name: 'Confidence 5 of 5' }))
  await waitFor(() => expect(calls.filter((c) => c.key.startsWith('PUT /api/topics')).length).toBe(2))
  expect(calls.filter((c) => c.key.startsWith('PUT /api/topics'))[1]?.body).toEqual({ status: 'in_progress', confidence: 5 })

  // A locked topic can still be opened, and says what it needs first.
  await user.click(bayes)
  expect(bayes).toHaveAttribute('aria-expanded', 'true')
  expect(counting).toHaveAttribute('aria-expanded', 'false')
  const panel = document.getElementById(bayes.getAttribute('aria-controls')!)!
  expect(within(panel).getByText(/Needs Counting first/)).toBeInTheDocument()
  expect(location()).toBe('/roadmap?track=probability&topic=prob-bayes')
})

it('switches tracks from the tabs and keeps the track in the URL', async () => {
  screenIs('wide')
  routes = { 'GET /api/roadmap': () => ({ status: 200, body: roadmap }) }
  const user = userEvent.setup()
  wrap(<Roadmap />, '/roadmap')
  await user.click(await screen.findByRole('tab', { name: /Coding/ }))
  expect(screen.getByRole('tab', { name: /Coding/ })).toHaveAttribute('aria-selected', 'true')
  expect(location()).toBe('/roadmap?track=coding')
  expect(screen.queryByRole('button', { name: /Counting/ })).not.toBeInTheDocument()
  const arrays = screen.getByRole('button', { name: /Arrays/ })
  expect(arrays).toHaveAttribute('aria-expanded', 'true')
  const panel = document.getElementById(arrays.getAttribute('aria-controls')!)!
  expect(within(panel).getByText('4 of 10 solved, contest weight 5 of 5, about 5h')).toBeInTheDocument()
  expect(within(panel).getByRole('link', { name: /Two Sum/ })).toHaveAttribute('href', 'https://leetcode.com/problems/two-sum/')

  // Arrow keys move between tracks too.
  await user.keyboard('{ArrowLeft}')
  expect(screen.getByRole('tab', { name: /Probability/ })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('checkbox', { name: 'Read ch. 1' })).toBeInTheDocument()
})

it('opens the track named in the URL', async () => {
  screenIs('wide')
  routes = { 'GET /api/roadmap': () => ({ status: 200, body: roadmap }) }
  wrap(<Roadmap />, '/roadmap?track=coding')
  expect(await screen.findByRole('tab', { name: /Coding/ })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('heading', { name: 'Arrays', level: 2 })).toBeInTheDocument()
})

it('opens a topic over the map on a phone, and closing it goes back to the map', async () => {
  screenIs('narrow')
  routes = { 'GET /api/roadmap': () => ({ status: 200, body: roadmap }) }
  const user = userEvent.setup()
  wrap(<Roadmap />, '/roadmap')
  const counting = await screen.findByRole('button', { name: /Counting/ })
  expect(counting).toHaveAttribute('aria-current', 'step')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await user.click(counting)
  const sheet = screen.getByRole('dialog', { name: 'Counting' })
  expect(within(sheet).getByRole('checkbox', { name: 'Read ch. 1' })).toBeInTheDocument()
  await user.click(within(sheet).getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(location()).toBe('/roadmap?track=probability')
})

const progress: ProgressData = {
  solved: { All: 24, Easy: 21, Medium: 2, Hard: 1 },
  topics: [
    { id: 'cp-arrays', name: 'Arrays', solved: 4, target: 10, importance: 5, unlocked: true },
    { id: 'cp-graphs', name: 'Graphs (BFS/DFS)', solved: 0, target: 25, importance: 4, unlocked: false },
  ],
  solved_over_time: [],
  activity: [{ date: '2026-12-20', submissions: 3 }],
  syllabus: [{ track: 'probability', name: 'Probability', done: 0, total: 1 }],
  weekly_minutes: [{ week_start: '2026-12-21', planned: 120, done: 30, budget: null }],
}

function progressRoutes() {
  routes = {
    'GET /api/progress': () => ({ status: 200, body: progress }),
    'GET /api/today': () => ({ status: 200, body: today }),
    'GET /api/roadmap': () => ({ status: 200, body: roadmap }),
  }
}

it('shows each coding topic as a dune with its count on the first tab', async () => {
  progressRoutes()
  wrap(<Progress />, '/progress')
  expect(await screen.findByRole('tab', { name: 'Coding' })).toHaveAttribute('aria-selected', 'true')
  const arrays = screen.getByRole('link', { name: /Arrays/ })
  expect(arrays).toHaveTextContent('4 of 10')
  expect(arrays).toHaveAttribute('href', '/roadmap?track=coding&topic=cp-arrays')
  expect(screen.getByRole('link', { name: /Graphs/ })).toHaveTextContent('Locked')
})

it('opens the tab named in the URL and keeps switching tabs in it', async () => {
  progressRoutes()
  const user = userEvent.setup()
  wrap(<Progress />, '/progress?tab=topics')
  expect(await screen.findByRole('tab', { name: 'Coding targets' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('heading', { name: 'Solved vs target' })).toBeInTheDocument()

  await user.click(screen.getByRole('tab', { name: 'Quant tracks' }))
  expect(await screen.findByRole('link', { name: /Bayes/ })).toHaveTextContent('Locked')

  await user.click(screen.getByRole('tab', { name: 'Coding' }))
  expect(location()).toBe('/progress')
})
