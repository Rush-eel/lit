import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { fakeApi, makeTask, renderAt } from '../test/fakeApi'
import { Calendar } from './Calendar'

afterEach(() => vi.unstubAllGlobals())

it('selects a day and edits a task inline', async () => {
  const task = makeTask({ title: 'Stat 110 lecture', date: '2026-12-25', track: 'probability', est_minutes: 150, kind: 'reading' })
  const { patches } = fakeApi([task, makeTask({ title: 'Other', date: '2026-12-28', sort_order: 2 })])
  renderAt('/calendar', '/calendar', <Calendar />)

  const day = await screen.findByRole('button', {
    name: 'Friday, December 25, 1 planned, 3 LeetCode submissions',
  })
  await userEvent.click(day)
  expect(day).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('heading', { name: 'Friday, December 25' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Edit Stat 110 lecture' }))
  const title = screen.getByLabelText('Title')
  await userEvent.clear(title)
  await userEvent.type(title, 'Stat 110 lectures 1-2')
  const minutes = screen.getByLabelText('Minutes')
  await userEvent.clear(minutes)
  await userEvent.type(minutes, '90')
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-28' } })
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(patches()).toHaveLength(1))
  expect(patches()).toEqual([
    {
      path: `/api/tasks/${task.id}`,
      body: { title: 'Stat 110 lectures 1-2', est_minutes: 90, date: '2026-12-28', sort_order: 3 },
    },
  ])
  // It left Friday's panel and now shows on Monday the 28th.
  await waitFor(() => expect(screen.queryByText('Stat 110 lectures 1-2')).not.toBeInTheDocument())
  await userEvent.click(screen.getByRole('button', { name: /^Monday, December 28, 2 planned/ }))
  expect(await screen.findByText('Stat 110 lectures 1-2')).toBeInTheDocument()
  expect(screen.getByText('Probability, 1h 30m')).toBeInTheDocument()
})
