import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { vi } from 'vitest'
import type { Task } from '../api/types'

let nextId = 0
export const makeTask = (o: Partial<Task>): Task => ({
  id: ++nextId, plan_id: 1, date: '2026-12-24', title: 't', kind: 'custom', ref: null, track: 'coding',
  est_minutes: 30, status: 'todo', completed_at: null, sort_order: 0, url: null, ...o,
})

/**
 * A tiny in-memory backend behind `fetch`: today is Thu 2026-12-24 and the user is connected.
 * `extra` answers more routes, keyed like "GET /api/journey".
 * PATCH /api/tasks/:id edits the stored task, so refetches see the change.
 */
export function fakeApi(tasks: Task[], extra: Record<string, unknown> = {}) {
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://x')
    const path = url.pathname
    const method = init?.method ?? 'GET'
    if (`${method} ${path}` in extra) return json(extra[`${method} ${path}`])
    if (path === '/api/settings')
      return json({ leetcode_username: 'me', contest_date: null, phase2_start_date: null, weekly_hours: 7, study_days: [1, 2, 3, 4, 5, 6, 7], timezone: 'UTC' })
    if (path === '/api/today')
      return json({ date: '2026-12-24', phase: 'phase1', days_until_contest: null, streak: 0, tasks: [], last_sync: null })
    if (path.startsWith('/api/plans/'))
      return json({
        id: 1, week_start: '2026-12-21', phase: 'phase1', hours_budget: 7, generated_at: '2026-12-21T00:00:00',
        focus: [{ track: 'coding', topic_id: 'bs', reason: 'Binary search: 1/15 target solved' }],
        tasks: tasks.filter((t) => t.date >= '2026-12-21' && t.date <= '2026-12-27'),
      })
    if (path === '/api/tasks') {
      const from = url.searchParams.get('from')!
      const to = url.searchParams.get('to')!
      return json(tasks.filter((t) => t.date >= from && t.date <= to))
    }
    if (path === '/api/progress') return json({ activity: [{ date: '2026-12-25', submissions: 3 }] })
    const m = path.match(/^\/api\/tasks\/(\d+)$/)
    if (m && method === 'PATCH') {
      const t = tasks.find((x) => x.id === Number(m[1]))!
      Object.assign(t, JSON.parse(String(init?.body)))
      return json(t)
    }
    return new Response(JSON.stringify({ detail: `unmocked ${method} ${path}` }), { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  const patches = () =>
    fetchMock.mock.calls
      .filter(([, init]) => init?.method === 'PATCH')
      .map(([input, init]) => ({ path: String(input), body: JSON.parse(String(init?.body)) as unknown }))
  return { fetchMock, patches }
}

export function renderAt(path: string, route: string, element: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
