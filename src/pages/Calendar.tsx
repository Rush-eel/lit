import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useProgress, useSettings, useTasks, useToday } from '../api/hooks'
import type { Task } from '../api/types'
import { AddTask } from '../components/AddTask'
import { TaskRow } from '../components/TaskRow'
import { Button, ErrorNote, IconButton, Loading, PageHeader, Panel } from '../components/ui'
import { activityLevel, activityScale, dayLabel, summarizeDay } from '../lib/calendar'
import { addMonths, formatDate, formatMinutes, monthGrid, monthStart } from '../lib/dates'
import { byOrder, groupByDate, totals } from '../lib/tasks'
import { trackColor } from '../lib/tracks'
import { lastOrder } from '../lib/week'

const DOT_CAP = 4
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
/** Activity shades, light to dark: one hue mixed into the surface. */
const SHADE = [0, 14, 26, 40, 56]
const shade = (level: number) =>
  level ? `color-mix(in srgb, var(--t-coding) ${SHADE[level]}%, var(--surface))` : undefined

export function Calendar() {
  const settings = useSettings()
  const today = useToday(!!settings.data?.leetcode_username)
  const todayDate = today.data?.date
  const [params, setParams] = useSearchParams()
  const monthParam = params.get('month')
  const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? `${monthParam}-01` : todayDate && monthStart(todayDate)
  const grid = useMemo(() => (month ? monthGrid(month) : []), [month])
  const tasks = useTasks(grid[0] ?? '', grid.at(-1) ?? '', grid.length > 0)
  const progress = useProgress()
  const [picked, setPicked] = useState<string | null>(null)

  const error = settings.error ?? today.error ?? tasks.error
  if (error)
    return (
      <ErrorNote
        error={error}
        retry={() => {
          settings.refetch()
          today.refetch()
          tasks.refetch()
        }}
      />
    )
  if (!todayDate || !month || !tasks.data) return <Loading />

  // A picked day sticks while it is on screen; otherwise today, or the 1st of the month shown.
  const selected =
    picked && grid.includes(picked) ? picked : todayDate.startsWith(month.slice(0, 7)) ? todayDate : month
  const go = (m: string | null) => {
    setParams(m ? { month: m.slice(0, 7) } : {}, { replace: true })
  }

  return (
    <>
      <PageHeader title={formatDate(month, { month: 'long', year: 'numeric' })}>
        <IconButton label="Previous month" className="max-sm:size-10" onClick={() => go(addMonths(month, -1))}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <IconButton label="Next month" className="max-sm:size-10" onClick={() => go(addMonths(month, 1))}>
          <ChevronRight className="size-4" />
        </IconButton>
        <Button
          className="max-sm:min-h-10"
          disabled={month === monthStart(todayDate) && selected === todayDate}
          onClick={() => {
            go(null)
            setPicked(todayDate)
          }}
        >
          Today
        </Button>
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <MonthGrid
          month={month}
          grid={grid}
          today={todayDate}
          selected={selected}
          select={setPicked}
          tasks={tasks.data}
          activity={progress.data?.activity}
        />
        <DayPanel date={selected} today={todayDate} tasks={tasks.data} activity={progress.data?.activity} />
      </div>
    </>
  )
}

type Activity = { date: string; submissions: number }[] | undefined

function MonthGrid({
  month,
  grid,
  today,
  selected,
  select,
  tasks,
  activity,
}: {
  month: string
  grid: string[]
  today: string
  selected: string
  select: (d: string) => void
  tasks: Task[]
  activity: Activity
}) {
  const byDate = useMemo(() => groupByDate(tasks), [tasks])
  const subs = useMemo(() => new Map((activity ?? []).map((a) => [a.date, a.submissions])), [activity])
  const scale = useMemo(() => activityScale((activity ?? []).map((a) => a.submissions)), [activity])
  const inMonth = (d: string) => d.slice(0, 7) === month.slice(0, 7)

  return (
    <div>
      <Panel className="p-1.5 sm:p-2">
        <div aria-hidden className="grid grid-cols-7 gap-1 pb-1 text-center text-xs text-muted">
          {WEEKDAYS.map((w) => (
            <span key={w}>
              <span className="sm:hidden">{w[0]}</span>
              <span className="hidden sm:inline">{w}</span>
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {grid.map((d) => {
            const s = summarizeDay(byDate.get(d) ?? [], DOT_CAP)
            const n = subs.get(d) ?? 0
            const isSel = d === selected
            const isToday = d === today
            return (
              <button
                key={d}
                type="button"
                aria-label={dayLabel(formatDate(d, { weekday: 'long', month: 'long', day: 'numeric' }), s, n)}
                aria-pressed={isSel}
                aria-current={isToday ? 'date' : undefined}
                onClick={() => select(d)}
                className={`flex h-14 min-w-0 flex-col items-start justify-between rounded-lg p-1.5 text-left transition-colors sm:h-20 sm:p-2 ${
                  isSel ? 'ring-2 ring-ink ring-inset' : 'hover:ring-1 hover:ring-line hover:ring-inset'
                } ${inMonth(d) ? '' : 'opacity-45'}`}
                style={{ background: shade(activityLevel(n, scale)) }}
              >
                <span
                  className={`grid h-5 min-w-5 place-items-center rounded-md px-1 text-xs tabular-nums sm:text-sm ${
                    isToday ? 'bg-ink font-semibold text-bg' : inMonth(d) ? 'font-medium' : 'text-muted'
                  }`}
                >
                  {formatDate(d, { day: 'numeric' })}
                </span>
                {(s.dots.length > 0 || s.more > 0) && (
                  <span aria-hidden className="flex flex-wrap items-center gap-[3px] sm:gap-1">
                    {s.dots.map((dot) => (
                      <span
                        key={dot.id}
                        className="size-1.5 rounded-full sm:size-2"
                        style={
                          dot.done
                            ? { background: trackColor(dot.track) }
                            : { boxShadow: `inset 0 0 0 1.5px ${trackColor(dot.track)}` }
                        }
                      />
                    ))}
                    {s.more > 0 && <span className="text-[10px] leading-none text-muted sm:text-xs">+{s.more}</span>}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </Panel>
      <Legend />
    </div>
  )
}

function Legend() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-xs text-muted">
      <span className="flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-muted" /> Done
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2 rounded-full" style={{ boxShadow: 'inset 0 0 0 1.5px var(--muted)' }} /> Planned
      </span>
      <span className="flex items-center gap-1.5">
        LeetCode submissions: fewer
        {[1, 2, 3, 4].map((l) => (
          <span key={l} className="size-3 rounded-[3px] ring-1 ring-line ring-inset" style={{ background: shade(l) }} />
        ))}
        more
      </span>
    </div>
  )
}

function DayPanel({ date, today, tasks, activity }: { date: string; today: string; tasks: Task[]; activity: Activity }) {
  const day = tasks.filter((t) => t.date === date).sort(byOrder)
  const { planned, done } = totals(day)
  const submissions = activity?.find((a) => a.date === date)?.submissions ?? 0
  const facts = [
    planned > 0 && `${formatMinutes(done)} of ${formatMinutes(planned)} done`,
    submissions > 0 && `${submissions} LeetCode submission${submissions === 1 ? '' : 's'}`,
  ].filter(Boolean)

  return (
    <section aria-labelledby="day-title" className="lg:sticky lg:top-10">
      <h2 id="day-title" className="font-semibold">
        {formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}
        {date === today && <span className="ml-2 text-sm font-normal text-muted">Today</span>}
      </h2>
      <p className="mb-3 text-sm text-muted">{facts.length ? facts.join(' · ') : 'Nothing planned'}</p>
      {day.length > 0 && (
        <Panel className="mb-3">
          <ul className="divide-y divide-line">
            {day.map((t) => (
              <TaskRow key={t.id} task={t} editable orderFor={(d) => lastOrder(tasks, d, t.id)} />
            ))}
          </ul>
        </Panel>
      )}
      <AddTask date={date} />
    </section>
  )
}
