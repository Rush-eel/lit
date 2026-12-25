import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { fakeApi, makeTask, renderAt } from '../test/fakeApi'
import { Today } from './Today'

afterEach(() => vi.unstubAllGlobals())

it('puts the first open task up front and moves on when it is done', async () => {
  const api = fakeApi([
    makeTask({ id: 901, title: 'Second', sort_order: 2 }),
    makeTask({ id: 902, title: 'First', sort_order: 1, url: 'https://x.test/first' }),
    makeTask({ id: 903, title: 'Tomorrow', date: '2026-12-25' }),
  ])
  renderAt('/', '/', <Today />)

  expect(await screen.findByRole('heading', { name: 'First' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Start/ })).toHaveAttribute('href', 'https://x.test/first')
  expect(screen.getByText('2 tasks, about 1h.')).toBeInTheDocument()
  const later = screen.getByRole('heading', { name: 'After that' }).closest('section')!
  expect(within(later).getByText('Second')).toBeInTheDocument()
  // Later days stay out of sight until asked for.
  expect(screen.queryByText('Tomorrow')).not.toBeInTheDocument()

  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Edit First' }))
  expect(screen.getByRole('form', { name: 'Edit First' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByRole('heading', { name: 'Second' })).toBeInTheDocument()
  await waitFor(() => expect(api.patches()).toEqual([{ path: '/api/tasks/902', body: { status: 'done' } }]))

  await user.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByRole('heading', { name: 'That’s today done' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Finished' })).toBeInTheDocument()
})

it('fetches other problems only when asked', async () => {
  const api = fakeApi([makeTask({ id: 911, title: 'Only one' })])
  renderAt('/', '/', <Today />)
  await screen.findByRole('heading', { name: 'Only one' })
  const asked = () => api.fetchMock.mock.calls.some(([u]) => String(u) === '/api/next')
  expect(asked()).toBe(false)
  await userEvent.click(screen.getByText('Do a different problem'))
  await waitFor(() => expect(asked()).toBe(true))
})

it('swaps the day for five minutes and can undo it', async () => {
  const day = { task_id: 922, moved: [{ id: 921, date: '2026-12-24', sort_order: 0 }] }
  const api = fakeApi([makeTask({ id: 921, title: 'Long reading', kind: 'reading' }), makeTask({ id: 922, title: 'Recall', plan_id: null })], {
    'POST /api/today/short': day,
    'POST /api/today/short/undo': {},
  })
  renderAt('/', '/', <Today />)
  await userEvent.click(await screen.findByRole('button', { name: /Short on time/ }))
  expect(await screen.findByText(/1 task moved/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(screen.queryByText(/1 task moved/)).not.toBeInTheDocument())
  const undo = api.fetchMock.mock.calls.find(([u]) => String(u) === '/api/today/short/undo')
  expect(JSON.parse(String(undo?.[1]?.body))).toEqual(day)
})

it('stops offering undo once the short task is done', async () => {
  fakeApi([makeTask({ id: 931, title: 'Recall', plan_id: null, sort_order: -1 }), makeTask({ id: 932, title: 'Reading', kind: 'reading' })], {
    'POST /api/today/short': { task_id: 931, moved: [{ id: 932, date: '2026-12-24', sort_order: 0 }] },
  })
  renderAt('/', '/', <Today />)
  await userEvent.click(await screen.findByRole('button', { name: /Short on time/ }))
  await screen.findByText(/1 task moved/)
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  await waitFor(() => expect(screen.queryByText(/1 task moved/)).not.toBeInTheDocument())
})

it('does not offer the short day for tasks you added yourself', async () => {
  fakeApi([makeTask({ title: 'Mine', plan_id: null, kind: 'reading' }), makeTask({ title: 'Also mine', kind: 'custom' })])
  renderAt('/', '/', <Today />)
  await screen.findByRole('heading', { name: 'Mine' })
  expect(screen.queryByRole('button', { name: /Short on time/ })).not.toBeInTheDocument()
})

it('opens one extra at a time below the menu, leaving the day above alone', async () => {
  fakeApi([makeTask({ id: 941, title: 'Main thing', kind: 'reading' })])
  renderAt('/', '/', <Today />)
  const add = await screen.findByRole('button', { name: 'Add a task' })
  const other = screen.getByRole('button', { name: 'Do a different problem' })
  const above = add.parentElement!.parentElement!
  const before = above.children.length
  await userEvent.click(add)
  const panel = screen.getByRole('region', { name: 'Add a task' })
  expect(above).not.toContainElement(panel)
  expect(above.children.length).toBe(before)
  await userEvent.click(other)
  expect(screen.queryByRole('region', { name: 'Add a task' })).not.toBeInTheDocument()
  await userEvent.click(other)
  expect(other).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('region', { name: 'Do a different problem' })).not.toBeInTheDocument()
})
