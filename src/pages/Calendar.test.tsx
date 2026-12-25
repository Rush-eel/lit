import { fireEvent, screen, waitFor, within } from '@testing-library/react'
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
    name: 'Friday, December 25, 1 planned',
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
  const panel = () => screen.getByRole('region', { name: /^(Monday|Friday), December/ })
  await waitFor(() => expect(within(panel()).queryByText('Stat 110 lectures 1-2')).not.toBeInTheDocument())
  await userEvent.click(screen.getByRole('button', { name: /^Monday, December 28, 2 planned/ }))
  expect(await within(panel()).findByText('Stat 110 lectures 1-2')).toBeInTheDocument()
  expect(screen.getByText('Probability, 1h 30m')).toBeInTheDocument()
})

const dayCells = () => screen.getAllByRole('button', { name: /, (no tasks|\d+ (planned|done))/ })
const taskRanges = (fetchMock: ReturnType<typeof fakeApi>['fetchMock']) =>
  fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/api/tasks?'))

it('shows five weeks from this one by default and moves by the span of the view', async () => {
  const { fetchMock } = fakeApi([makeTask({ title: 'Prefix sums', date: '2027-01-20' })])
  renderAt('/calendar', '/calendar', <Calendar />)

  expect(await screen.findByRole('heading', { name: 'December – January 2027' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '5 weeks' })).toHaveAttribute('aria-pressed', 'true')
  expect(dayCells()).toHaveLength(35)
  expect(screen.getByRole('button', { name: 'Monday, December 21, no tasks' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sunday, January 24, no tasks' })).toBeInTheDocument()
  // Today is selected and its tasks fill the side rail.
  expect(screen.getByRole('button', { name: /^Thursday, December 24/ })).toHaveAttribute('aria-current', 'date')
  expect(screen.getByRole('heading', { name: 'Thursday, December 24, today' })).toBeInTheDocument()
  expect(within(screen.getByRole('button', { name: 'Wednesday, January 20, 1 planned' })).getByText('Prefix sums')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Next 5 weeks' }))
  expect(await screen.findByRole('button', { name: 'Monday, January 25, no tasks' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sunday, February 28, no tasks' })).toBeInTheDocument()
  expect(taskRanges(fetchMock)).toContain('/api/tasks?from=2027-01-25&to=2027-02-28')

  await userEvent.click(screen.getByRole('button', { name: 'Today' }))
  await userEvent.click(screen.getByRole('button', { name: 'Month' }))
  expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
  expect(dayCells()).toHaveLength(35)
  expect(screen.getByRole('button', { name: 'Monday, November 30, no tasks' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Next month' }))
  expect(await screen.findByRole('heading', { name: 'January 2027' })).toBeInTheDocument()
  expect(taskRanges(fetchMock)).toContain('/api/tasks?from=2026-12-28&to=2027-01-31')

  await userEvent.click(screen.getByRole('button', { name: '5 weeks' }))
  expect(await screen.findByRole('heading', { name: 'December – January 2027' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Monday, December 28, no tasks' })).toBeInTheDocument()
})

it('says which weeks ahead are not planned and plans one only when asked', async () => {
  const { fetchMock } = fakeApi([
    makeTask({ title: 'Review', date: '2026-12-29', est_minutes: 60 }),
    makeTask({ title: 'Dentist', date: '2027-01-05', plan_id: null }),
  ])
  renderAt('/calendar', '/calendar', <Calendar />)

  const ahead = (await screen.findByRole('heading', { name: 'Weeks ahead' })).closest('section')!
  await within(ahead).findByRole('link', { name: 'Dec 28' })
  expect(within(ahead).getByRole('img', { name: 'Coding 1h' })).toBeInTheDocument()
  expect(within(ahead).getAllByText('Not planned yet')).toHaveLength(3)
  const plans = () => fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/api/plans/'))
  expect(plans()).toEqual(['/api/plans/2026-12-21'])

  await userEvent.click(within(ahead).getByRole('button', { name: 'Plan this week, January 4' }))
  await waitFor(() => expect(plans()).toContain('/api/plans/2027-01-04'))
  expect(plans().filter((u) => u !== '/api/plans/2026-12-21')).toEqual(['/api/plans/2027-01-04'])

  fetchMock.mockClear()
  await userEvent.click(within(ahead).getByRole('button', { name: /^Plan all/ }))
  await waitFor(() => expect(plans()).toContain('/api/plans/2027-01-18'))
  expect(plans()).toContain('/api/plans/2027-01-11')
})
