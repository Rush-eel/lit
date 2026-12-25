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
  // Later days exist only inside the closed fold.
  expect(screen.getByText('Tomorrow').closest('details')).not.toHaveAttribute('open')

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
