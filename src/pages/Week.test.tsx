import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { fakeApi, makeTask, renderAt } from '../test/fakeApi'
import { Week } from './Week'

afterEach(() => vi.unstubAllGlobals())

it('moves a task to another day without dragging, last in that day', async () => {
  const task = makeTask({ title: 'Binary Search (Easy)', date: '2026-12-24' })
  const { patches } = fakeApi([
    task,
    makeTask({ title: 'Already there', date: '2026-12-26', sort_order: 3 }),
  ])
  renderAt('/week/2026-12-21', '/week/:monday?', <Week />)

  const thursday = await screen.findByRole('group', { name: 'Thursday, December 24' })
  expect(within(thursday).getByText('Binary Search (Easy)')).toBeInTheDocument()
  // The focus reason is split into a heading and its detail.
  expect(screen.getByRole('heading', { name: 'Binary search' })).toBeInTheDocument()
  expect(screen.getByText('Coding · 1/15 target solved')).toBeInTheDocument()

  await userEvent.selectOptions(screen.getByLabelText('Move Binary Search (Easy) to'), '2026-12-26')

  await waitFor(() => expect(patches()).toHaveLength(1))
  expect(patches()).toEqual([{ path: `/api/tasks/${task.id}`, body: { date: '2026-12-26', sort_order: 4 } }])
  const saturday = screen.getByRole('group', { name: 'Saturday, December 26' })
  await waitFor(() => expect(within(saturday).getByText('Binary Search (Easy)')).toBeInTheDocument())
  expect(within(saturday).getAllByRole('checkbox').map((c) => c.getAttribute('aria-label'))).toEqual([
    'Already there',
    'Binary Search (Easy)',
  ])
})

it("doesn't create a future week's plan just by looking at it", async () => {
  const { fetchMock } = fakeApi([makeTask({ title: 'Dentist', date: '2026-12-29', plan_id: null })])
  renderAt('/week/2026-12-28', '/week/:monday?', <Week />)
  const tuesday = await screen.findByRole('group', { name: 'Tuesday, December 29' })
  expect(within(tuesday).getByText('Dentist')).toBeInTheDocument()
  expect(screen.getByText(/Not planned yet\. lit plans a week when it starts/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Regenerate' })).not.toBeInTheDocument()
  expect(fetchMock.mock.calls.map(([u]) => String(u))).not.toContain('/api/plans/2026-12-28')
})
