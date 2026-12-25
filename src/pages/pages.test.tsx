import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Roadmap as RoadmapData, Settings as SettingsData, Today } from '../api/types'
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

function wrap(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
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
  ],
}

it('sends both status and confidence when the topic status changes', async () => {
  routes = {
    'GET /api/roadmap': () => ({ status: 200, body: roadmap }),
    'PUT /api/topics/prob-counting/progress': () => ({ status: 200, body: {} }),
  }
  const user = userEvent.setup()
  wrap(<Roadmap />)
  // The first unlocked topic opens by default; the locked one stays shut but names what it needs.
  const counting = await screen.findByRole('button', { name: /Counting/ })
  expect(counting).toHaveAttribute('aria-expanded', 'true')
  const bayes = screen.getByRole('button', { name: /Bayes/ })
  expect(bayes).toHaveAttribute('aria-expanded', 'false')

  await user.click(screen.getByRole('radio', { name: 'In progress' }))
  await waitFor(() => expect(calls.some((c) => c.key === 'PUT /api/topics/prob-counting/progress')).toBe(true))
  expect(calls.find((c) => c.key === 'PUT /api/topics/prob-counting/progress')?.body).toEqual({
    status: 'in_progress',
    confidence: 3,
  })

  await user.click(screen.getByRole('radio', { name: 'Confidence 5 of 5' }))
  await waitFor(() => expect(calls.filter((c) => c.key.startsWith('PUT /api/topics')).length).toBe(2))
  expect(calls.filter((c) => c.key.startsWith('PUT /api/topics'))[1]?.body).toEqual({ status: 'in_progress', confidence: 5 })

  await user.click(bayes)
  expect(bayes).toHaveAttribute('aria-expanded', 'true')
  const panel = document.getElementById(bayes.getAttribute('aria-controls')!)!
  expect(within(panel).getByText(/Needs Counting first/)).toBeInTheDocument()
})
