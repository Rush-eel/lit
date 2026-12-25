import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { Entry, Journal as JournalData } from '../api/types'
import { fakeApi, makeTask, renderAt } from '../test/fakeApi'
import { Journal } from './Journal'
import { JournalProblem } from './JournalProblem'
import { Today } from './Today'

afterEach(() => vi.unstubAllGlobals())

const entry = (o: Partial<Entry>): Entry => ({
  id: 1, date: '2026-12-20', outcome: 'solved', tries: 1, minutes: null, struggle: '', improve: '', idea: '', ...o,
})
const ref = (slug: string, title: string, topic: string) => ({
  slug, title, topic, difficulty: 'Easy' as const, url: `https://leetcode.com/problems/${slug}/`,
})
const journal: JournalData = {
  today: '2026-12-24',
  problems: [
    { ...ref('two-sum', 'Two Sum', 'Arrays'), next_review: '2026-12-22',
      attempts: [entry({ id: 2, outcome: 'stuck', tries: 3, struggle: 'off by one' }), entry({ id: 1, date: '2026-12-10' })] },
    { ...ref('valid-tree', 'Valid Tree', 'Trees'), next_review: '2026-12-30', attempts: [entry({ id: 3 })] },
  ],
  unwritten: [{ ...ref('climb', 'Climbing Stairs', 'DP'), solved: '2026-12-19' }],
}
const sent = (api: ReturnType<typeof fakeApi>, method: string) => {
  const call = api.fetchMock.mock.calls.find(([, init]) => init?.method === method)
  return call && { url: String(call[0]), body: JSON.parse(String(call[1]?.body)) as unknown }
}

it('lists problems with attempts and reviews, and filters them', async () => {
  fakeApi([], { 'GET /api/journal': journal })
  renderAt('/journal', '/journal', <Journal />)
  const row = await screen.findByRole('link', { name: /Two Sum/ })
  expect(row).toHaveTextContent('Got stuck')
  expect(row).toHaveTextContent('4 attempts, review now')
  expect(screen.getByRole('link', { name: /Climbing Stairs/ })).toHaveAttribute('href', '/journal/climb')
  await userEvent.selectOptions(screen.getByLabelText('Topic'), 'Trees')
  expect(screen.queryByRole('link', { name: /Two Sum/ })).not.toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('Topic'), 'Every topic')
  await userEvent.click(screen.getByRole('tab', { name: /Due for review/ }))
  expect(screen.queryByRole('link', { name: /Valid Tree/ })).not.toBeInTheDocument()
})

it('hides the notes of a due problem until asked, then edits one', async () => {
  const api = fakeApi([], { 'GET /api/journal': journal, 'PUT /api/journal/entries/2': { id: 2 } })
  renderAt('/journal/two-sum', '/journal/:slug', <JournalProblem />)
  const show = await screen.findByRole('button', { name: 'Show my notes' })
  expect(screen.queryByText('off by one')).not.toBeInTheDocument()
  await userEvent.click(show)
  expect(screen.getByText('off by one')).toBeInTheDocument()
  const newest = screen.getAllByRole('article')[0]!
  await userEvent.click(within(newest).getByRole('button', { name: /^Edit/ }))
  await userEvent.type(screen.getByLabelText('The key idea, in your own words'), 'complement')
  await userEvent.click(screen.getByRole('button', { name: 'Save entry' }))
  await waitFor(() => expect(sent(api, 'PUT')?.body).toMatchObject({ outcome: 'stuck', tries: 3, idea: 'complement' }))
  await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument())
})

it('writes a first entry for a problem found by search', async () => {
  const api = fakeApi([], {
    'GET /api/journal': journal, 'GET /api/problems': [ref('climb', 'Climbing Stairs', 'DP')], 'POST /api/journal/climb': { id: 9 },
  })
  renderAt('/journal/climb', '/journal/:slug', <JournalProblem />)
  await userEvent.click(await screen.findByLabelText(/With a hint/))
  const tries = screen.getByLabelText('Attempts')
  await userEvent.clear(tries)
  await userEvent.type(tries, '4')
  await userEvent.type(screen.getByLabelText('Where did you struggle?'), 'base case')
  await userEvent.click(screen.getByRole('button', { name: 'Save entry' }))
  await waitFor(() => expect(sent(api, 'POST')?.body).toEqual({
    date: '2026-12-24', outcome: 'hint', tries: 4, minutes: null, struggle: 'base case', improve: '', idea: '',
  }))
})

it('asks how a finished problem went, in one tap, on Today', async () => {
  const done = makeTask({ kind: 'lc_problem', ref: 'climb', title: 'Climbing Stairs (Easy)', status: 'done' })
  const api = fakeApi([done], { 'GET /api/journal': journal, 'POST /api/journal/climb': { id: 9 } })
  renderAt('/', '/', <Today />)
  const ask = await screen.findByRole('group', { name: 'How did it go?' })
  expect(ask).toHaveTextContent('How did Climbing Stairs go?')
  await userEvent.click(within(ask).getByRole('button', { name: 'Got stuck' }))
  await waitFor(() => expect(sent(api, 'POST')).toMatchObject({ url: '/api/journal/climb', body: { outcome: 'stuck', tries: 1 } }))
})

it('sends a review task to its notes', async () => {
  fakeApi([makeTask({ kind: 'lc_problem', ref: 'two-sum', title: 'Review: Two Sum (Easy)' })], { 'GET /api/journal': journal })
  renderAt('/', '/', <Today />)
  expect(await screen.findByRole('link', { name: 'Then check your notes' })).toHaveAttribute('href', '/journal/two-sum')
})
