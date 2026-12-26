import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { Layout } from '../components/Layout'
import { fakeApi, renderAt } from '../test/fakeApi'
import type { Mistake, Sat, SatTask } from './api'
import { SatMath } from './SatMath'
import { SatMistakes } from './SatMistakes'
import { SatTests } from './SatTests'
import { SatToday } from './SatToday'

afterEach(() => vi.unstubAllGlobals())

const task = (o: Partial<SatTask>): SatTask => ({
  id: 'a', date: '2027-01-04', section: 'math', title: 't', minutes: 40, url: null, page: null, note: null, done: false, ...o,
})
const mistake = (o: Partial<Mistake>): Mistake => ({
  id: 1, section: 'math', skill: 'Algebra', why: 'careless', source: '', note: '', date: '2027-01-01', step: 0, due: '2027-01-04', ...o,
})
const problem = (id: string, name: string, result: 'right' | 'missed' | null = null) => ({
  id, name, result, level: 'Hard' as const, url: `https://www.bedrockprep.com/problems/p_${id}`,
})
const sat: Sat = {
  today: '2027-01-04', test_date: '2027-03-06', register_by: '2027-02-19',
  goal: { rw: 740, math: 800 },
  skills: { math: ['Algebra', 'Advanced math'], rw: ['Transitions', 'Boundaries'] },
  weeks: [{ start: '2027-01-04', focus: 'Functions' }],
  tasks: [
    task({ id: 'old', date: '2027-01-03', title: 'Go through your misses', page: 'mistakes' }),
    task({ id: 'now', title: 'Bedrock: functions', page: 'functions' }),
    task({ id: 'next', date: '2027-01-05', title: 'Grammar patterns', section: 'rw' }),
  ],
  groups: [
    { id: 'functions', name: 'Functions', problems: [problem('p1', 'Radical models', 'missed'), problem('p2', 'Regressions', 'right')] },
    { id: 'circles', name: 'Circles', problems: [problem('p3', 'Arc length')] },
  ],
  resources: [], tests: [{ id: 9, name: 'Practice test 4', date: '2027-01-02', rw: 650, math: 690 }], mistakes: [mistake({}), mistake({ id: 2, skill: 'Boundaries', section: 'rw', due: '2027-01-09' }), mistake({ id: 3, due: null })],
}
const setup = (extra = {}) => fakeApi([], { 'GET /api/sat': sat, ...extra })
const calls = (api: ReturnType<typeof fakeApi>) =>
  api.fetchMock.mock.calls
    .filter(([, init]) => init?.method && init.method !== 'GET')
    .map(([url, init]) => [init!.method, String(url), init!.body ? JSON.parse(String(init!.body)) : undefined])

it('shows the countdown, today, what is left over, and ticks tasks off', async () => {
  const api = setup({ 'PUT /api/sat/tasks/now': { id: 1 } })
  renderAt('/sat', '/sat', <SatToday />)
  expect(await screen.findByRole('heading', { name: '61 days to the SAT' })).toBeInTheDocument()
  expect(screen.getByText('1340')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Bedrock: functions' })).toHaveAttribute('href', '/sat/math?group=functions')
  expect(screen.getByRole('checkbox', { name: 'Go through your misses' })).toBeInTheDocument()
  expect(screen.getByText(/Next, Tuesday: Grammar patterns/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Bedrock: functions' }))
  expect(calls(api)).toEqual([['PUT', '/api/sat/tasks/now', undefined]])
})

it('opens the asked-for problem types and lists the missed ones', async () => {
  const api = setup({ 'PUT /api/sat/problems/p1': { id: 1 } })
  renderAt('/sat/math?group=circles', '/sat/math', <SatMath />)
  expect(await screen.findByRole('link', { name: /Arc length/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('tab', { name: /Missed/ }))
  expect(screen.queryByRole('link', { name: /Regressions/ })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Got it right: Radical models' }))
  expect(calls(api)).toEqual([['PUT', '/api/sat/problems/p1', { result: 'right' }]])
})

it('saves quick taps in order', async () => {
  const api = setup()
  const answer = api.fetchMock.getMockImplementation()!
  let release = () => {}
  api.fetchMock.mockImplementation(async (url, init) => {
    if (init?.method !== 'PUT') return answer(url, init)
    await new Promise<void>((r) => (release = r))
    return new Response('{}', { headers: { 'Content-Type': 'application/json' } })
  })
  renderAt('/sat/math?group=circles', '/sat/math', <SatMath />)
  await userEvent.click(await screen.findByRole('button', { name: 'Got it right: Arc length' }))
  await userEvent.click(screen.getByRole('button', { name: 'Missed it: Arc length' }))
  expect(calls(api)).toHaveLength(1)
  release()
  await waitFor(() => expect(calls(api).map((c) => c[2])).toEqual([{ result: 'right' }, { result: 'missed' }]))
  release()
})

it('adds a test score', async () => {
  const api = setup({ 'POST /api/sat/tests': { id: 1 } })
  renderAt('/sat/tests', '/sat/tests', <SatTests />)
  const form = await screen.findByRole('form', { name: 'Add a score' })
  await userEvent.selectOptions(within(form).getByLabelText('Test'), 'Practice test 7')
  await userEvent.type(within(form).getByLabelText('Math'), '780')
  await userEvent.type(within(form).getByLabelText('Reading and writing'), '720')
  await userEvent.click(within(form).getByRole('button', { name: 'Add score' }))
  expect(calls(api)).toEqual([['POST', '/api/sat/tests', { name: 'Practice test 7', date: '2027-01-04', math: 780, rw: 720 }]])
})

it('offers due mistakes first and saves a new one', async () => {
  const api = setup({ 'POST /api/sat/mistakes/1/redo': { id: 1 }, 'POST /api/sat/mistakes': { id: 4 } })
  renderAt('/sat/mistakes', '/sat/mistakes', <SatMistakes />)
  expect(await screen.findByRole('tab', { name: /To redo 1/ })).toHaveAttribute('aria-selected', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Got it this time' }))
  await userEvent.click(screen.getByRole('button', { name: 'Add a mistake' }))
  await userEvent.selectOptions(screen.getByLabelText('Section'), 'rw')
  await userEvent.selectOptions(screen.getByLabelText('Skill'), 'Boundaries')
  await userEvent.type(screen.getByLabelText('What to do next time'), 'two sentences')
  await userEvent.click(screen.getByRole('button', { name: 'Save mistake' }))
  expect(calls(api)).toEqual([
    ['POST', '/api/sat/mistakes/1/redo', { right: true }],
    ['POST', '/api/sat/mistakes', { section: 'rw', skill: 'Boundaries', why: 'concept', source: '', note: 'two sentences' }],
  ])
})

it('swaps the menu for its own', async () => {
  setup()
  renderAt('/sat', '/sat', <Layout />)
  const nav = screen.getByRole('navigation', { name: 'Main' })
  expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Today', 'Plan', 'Math', 'Tests', 'Mistakes', 'Home'])
})
