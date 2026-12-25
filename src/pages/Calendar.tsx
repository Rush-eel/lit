import { ChevronDown, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useSettings, useTasks, useToday } from '../api/hooks'
import type { Task } from '../api/types'
import { AddTask } from '../components/AddTask'
import { PlanWeekButton } from '../components/PlanWeekButton'
import { TaskChip, TrackMark } from '../components/TaskChip'
import { TaskRow } from '../components/TaskRow'
import { TimeBar } from '../components/TimeBar'
import { Button, ErrorNote, IconButton, Loading, PageHeader, SectionTitle } from '../components/ui'
import {
  WEEKS_SHOWN,
  dayLabel,
  isPlanned,
  shiftView,
  summarizeDay,
  viewDays,
  viewStart,
  viewTitle,
  weeksOf,
  type CalendarView,
} from '../lib/calendar'
import { addDays, formatDate, formatMinutes, weekStart } from '../lib/dates'
import { byOrder, groupByDate, totals } from '../lib/tasks'
import { isDate, lastOrder } from '../lib/week'

const CHIP_CAP = 4
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const VIEWS: { id: CalendarView; label: string }[] = [
  { id: 'weeks', label: '5 weeks' },
  { id: 'month', label: 'Month' },
]

export function Calendar() {
  const settings = useSettings()
  const connected = !!settings.data?.leetcode_username
  const today = useToday(connected)
  const todayDate = today.data?.date
  const [params, setParams] = useSearchParams()
  const view: CalendarView = params.get('view') === 'month' ? 'month' : 'weeks'
  const from = params.get('from')
  const anchor = from && isDate(from) ? from : todayDate
  const start = anchor ? viewStart(view, anchor) : undefined
  const days = useMemo(() => (start ? viewDays(view, start) : []), [view, start])
  const tasks = useTasks(days[0] ?? '', days.at(-1) ?? '', days.length > 0)
  // The weeks after this one, read the same way as the default view so the two share a request.
  const thisWeek = todayDate ? weekStart(todayDate) : ''
  const ahead = useTasks(thisWeek, thisWeek && addDays(thisWeek, WEEKS_SHOWN * 7 - 1), !!thisWeek)
  const [picked, setPicked] = useState<string | null>(null)

  const error = settings.error ?? today.error ?? tasks.error
  if (error)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote
          error={error}
          retry={() => {
            settings.refetch()
            today.refetch()
            tasks.refetch()
          }}
        />
      </div>
    )
  if (!settings.data || !todayDate || !start || !tasks.data) return <Loading />

  const home = viewStart(view, todayDate)
  // A picked day sticks while it is on screen; otherwise today, or the first day of the span.
  const selected = picked && days.includes(picked) ? picked : days.includes(todayDate) ? todayDate : start
  const go = (v: CalendarView, s: string) => {
    const next = new URLSearchParams()
    if (v === 'month') next.set('view', 'month')
    if (s !== viewStart(v, todayDate)) next.set('from', s)
    setParams(next, { replace: true })
  }
  const span = view === 'weeks' ? `${WEEKS_SHOWN} weeks` : 'month'
  const contest = settings.data.contest_date

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title={viewTitle(view, start, todayDate.slice(0, 4))}>
        <div role="group" aria-label="View" className="flex rounded-md border border-line bg-surface p-0.5">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => go(v.id, viewStart(v.id, selected))}
              className={`min-h-8 rounded-[4px] px-2.5 text-sm font-medium max-sm:min-h-9 ${
                view === v.id ? 'bg-band text-ink' : 'text-muted hover:text-ink'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <IconButton
          label={`Previous ${span}`}
          className="border border-line bg-surface max-sm:size-10"
          onClick={() => go(view, shiftView(view, start, -1))}
        >
          <ChevronLeft className="size-4" />
        </IconButton>
        <Button
          className="max-sm:min-h-10"
          disabled={start === home && selected === todayDate}
          onClick={() => {
            go(view, home)
            setPicked(todayDate)
          }}
        >
          Today
        </Button>
        <IconButton
          label={`Next ${span}`}
          className="border border-line bg-surface max-sm:size-10"
          onClick={() => go(view, shiftView(view, start, 1))}
        >
          <ChevronRight className="size-4" />
        </IconButton>
      </PageHeader>
      <div className="ruled flex-1 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Grid
          view={view}
          start={start}
          days={days}
          today={todayDate}
          selected={selected}
          select={setPicked}
          tasks={tasks.data}
          connected={connected}
        />
        <aside className="flex min-w-0 flex-col">
          <DayPanel date={selected} today={todayDate} tasks={tasks.data} />
          <WeeksAhead
            thisWeek={thisWeek}
            tasks={ahead.data}
            error={ahead.error}
            connected={connected}
            contest={contest && contest >= todayDate ? { date: contest, days: today.data?.days_until_contest } : null}
          />
        </aside>
      </div>
    </div>
  )
}

function Grid({
  view,
  start,
  days,
  today,
  selected,
  select,
  tasks,
  connected,
}: {
  view: CalendarView
  start: string
  days: string[]
  today: string
  selected: string
  select: (d: string) => void
  tasks: Task[]
  connected: boolean
}) {
  const byDate = useMemo(() => groupByDate(tasks), [tasks])
  // Future weeks the planner hasn't filled yet: said so in their Monday, not left blank.
  const unplanned = useMemo(
    () =>
      new Set(
        connected
          ? weeksOf(days, tasks)
              .filter((w) => w.monday > weekStart(today) && !isPlanned(w.tasks))
              .map((w) => w.monday)
          : [],
      ),
    [connected, days, tasks, today],
  )
  const inSpan = (d: string) => view === 'weeks' || d.slice(0, 7) === start.slice(0, 7)

  return (
    <div
      className="grid grid-cols-7 gap-px bg-line [grid-template-rows:auto_repeat(var(--rows),minmax(3.25rem,auto))] sm:[grid-template-rows:auto_repeat(var(--rows),minmax(8rem,1fr))]"
      style={{ '--rows': days.length / 7 } as CSSProperties}
    >
      {WEEKDAYS.map((w) => (
        <div key={w} aria-hidden className="bg-sunken px-1.5 py-1.5 text-sm font-semibold sm:px-2.5">
          <span className="sm:hidden">{w.slice(0, 2)}</span>
          <span className="hidden sm:inline">{w}</span>
        </div>
      ))}
      {days.map((d, i) => {
        const s = summarizeDay(byDate.get(d) ?? [], CHIP_CAP)
        const all = (byDate.get(d) ?? []).filter((t) => t.status !== 'skipped')
        const isSel = d === selected
        const isToday = d === today
        const past = d < today
        const dayNum = formatDate(d, { day: 'numeric' })
        const note = isToday ? 'Today' : dayNum === '1' || i === 0 ? formatDate(d, { month: 'short' }) : ''
        return (
          <button
            key={d}
            type="button"
            aria-label={dayLabel(formatDate(d, { weekday: 'long', month: 'long', day: 'numeric' }), s)}
            aria-pressed={isSel}
            aria-current={isToday ? 'date' : undefined}
            onClick={() => select(d)}
            className={`flex min-w-0 flex-col items-stretch gap-1 p-1 text-left sm:px-2 sm:py-1.5 ${
              isToday ? 'bg-now' : past ? 'bg-sunken' : 'bg-surface hover:bg-bg'
            } ${isToday ? 'ring-2 ring-ink ring-inset' : isSel ? 'ring-2 ring-accent ring-inset' : ''}`}
          >
            <span className="flex items-baseline gap-1">
              <span
                className={`font-serif text-lg leading-none tabular-nums sm:text-2xl ${past || !inSpan(d) ? 'text-muted' : ''}`}
              >
                {dayNum}
              </span>
              {note && (
                <span className={`min-w-0 truncate text-[11px] text-muted sm:text-xs ${isToday ? 'max-2xl:hidden' : ''}`}>
                  {note}
                </span>
              )}
              {s.minutes > 0 && (
                <span className="ml-auto hidden shrink-0 text-xs whitespace-nowrap text-muted tabular-nums sm:inline">
                  {formatMinutes(s.minutes)}
                </span>
              )}
            </span>
            <span className={`hidden flex-col gap-0.5 sm:flex ${inSpan(d) ? '' : 'opacity-60'}`}>
              {s.shown.map((t) => (
                <TaskChip key={t.id} task={t} />
              ))}
              {s.more > 0 && <span className="text-xs text-muted">+{s.more} more</span>}
            </span>
            {all.length > 0 && (
              <span className="flex flex-wrap gap-0.5 sm:hidden">
                {all.map((t) => (
                  <TrackMark key={t.id} task={t} />
                ))}
              </span>
            )}
            {unplanned.has(d) && <span className="hidden text-xs text-muted sm:block">Not planned yet</span>}
          </button>
        )
      })}
    </div>
  )
}

function DayPanel({ date, today, tasks }: { date: string; today: string; tasks: Task[] }) {
  const day = tasks.filter((t) => t.date === date).sort(byOrder)
  const { planned, done } = totals(day)
  return (
    <section aria-labelledby="day-title">
      <SectionTitle aside={planned > 0 && (done > 0 ? `${formatMinutes(done)} of ${formatMinutes(planned)}` : formatMinutes(planned))}>
        <span id="day-title">{formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        {date === today && <span className="sr-only">, today</span>}
      </SectionTitle>
      {day.length > 0 ? (
        <ul className="divide-y divide-line border-b border-line">
          {day.map((t) => (
            <TaskRow key={t.id} task={t} editable orderFor={(d) => lastOrder(tasks, d, t.id)} />
          ))}
        </ul>
      ) : (
        <p className="border-b border-line px-4 py-3 text-sm text-muted md:px-5">Nothing planned</p>
      )}
      <details className="group border-b border-line">
        <summary className="flex min-h-11 list-none items-center gap-2 px-4 text-sm text-muted hover:bg-sunken hover:text-ink md:px-5 [&::-webkit-details-marker]:hidden">
          <Plus aria-hidden className="size-4" />
          Add a task
          <ChevronDown aria-hidden className="ml-auto size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-4 pb-3 md:px-5">
          <AddTask key={date} date={date} />
        </div>
      </details>
    </section>
  )
}

function WeeksAhead({
  thisWeek,
  tasks,
  error,
  connected,
  contest,
}: {
  thisWeek: string
  tasks: Task[] | undefined
  error: Error | null
  connected: boolean
  contest: { date: string; days: number | null | undefined } | null
}) {
  const days = Array.from({ length: (WEEKS_SHOWN - 1) * 7 }, (_, i) => addDays(thisWeek, 7 + i))
  const weeks = tasks ? weeksOf(days, tasks) : []
  const unplanned = weeks.filter((w) => !isPlanned(w.tasks)).map((w) => w.monday)
  return (
    <section aria-labelledby="ahead-title">
      <SectionTitle>
        <span id="ahead-title">Weeks ahead</span>
      </SectionTitle>
      {error ? (
        <div className="p-3">
          <ErrorNote error={error} />
        </div>
      ) : !tasks ? (
        <p role="status" className="px-4 py-3 text-sm text-muted md:px-5">
          Loading…
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {weeks.map((w) => {
            const shown = w.tasks.filter((t) => t.status !== 'skipped')
            const minutes = totals(shown).planned
            const planned = isPlanned(w.tasks)
            return (
              <li key={w.monday} className="px-4 py-2 md:px-5">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold whitespace-nowrap">
                    <Link to={`/week/${w.monday}`} className="hover:underline">
                      {formatDate(w.monday, { month: 'short', day: 'numeric' })}
                    </Link>
                  </h3>
                  {!planned && <span className="min-w-0 truncate text-xs text-muted">Not planned yet</span>}
                  {planned && minutes > 0 && (
                    <span className="ml-auto text-xs text-muted tabular-nums">{formatMinutes(minutes)}</span>
                  )}
                  {!planned && connected && <PlanWeekButton mondays={[w.monday]} className="ml-auto" />}
                </div>
                {planned && <TimeBar tasks={shown} className="mt-1.5 h-1.5" />}
              </li>
            )
          })}
          {connected && unplanned.length > 1 && (
            <li className="px-4 py-2 md:px-5">
              <PlanWeekButton mondays={unplanned} label={`Plan all ${unplanned.length} weeks`} />
            </li>
          )}
        </ul>
      )}
      {contest && (
        <p className="border-t border-line px-4 py-2.5 text-sm md:px-5">
          <strong className="font-semibold">{formatDate(contest.date, { month: 'short', day: 'numeric' })}</strong>{' '}
          <span className="text-muted">
            Contest
            {contest.days === 0 ? ', today' : contest.days === 1 ? ', tomorrow' : contest.days ? `, in ${contest.days} days` : ''}
          </span>
        </p>
      )}
    </section>
  )
}
