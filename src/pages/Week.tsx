import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Activators,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core'
import { ArrowRightLeft, ChevronLeft, ChevronRight, ExternalLink, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode, type SyntheticEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { usePlan, useRegenerate, useSettings, useTasks, useToday, useUpdateTask } from '../api/hooks'
import type { Focus, Plan, Task } from '../api/types'
import { TaskCheck } from '../components/TaskRow'
import { Button, ErrorNote, Loading, PageHeader, Panel, SectionTitle, TrackDot } from '../components/ui'
import { addDays, formatDate, formatMinutes, weekDays, weekStart } from '../lib/dates'
import { groupByDate, minutesByTrack, totals } from '../lib/tasks'
import { PHASES, trackColor, trackName } from '../lib/tracks'
import { moveTo, splitReason, weekRange } from '../lib/week'

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

export function Week() {
  const { monday: param } = useParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const connected = !!settings.data?.leetcode_username
  const today = useToday(connected)
  const todayDate = today.data?.date
  const valid = param === undefined || isDate(param)
  const monday = param && valid ? weekStart(param) : todayDate ? weekStart(todayDate) : undefined
  const future = !!monday && !!todayDate && monday > weekStart(todayDate)
  // Reading a week's plan creates it. A plan made early misses later solves, so looking at a
  // future week doesn't make one: that takes the "Plan this week now" button.
  const from = monday ?? ''
  const to = monday ? addDays(monday, 6) : ''
  const loose = useTasks(from, to, !!monday && (!connected || future))
  const planEnabled = connected && valid && !!monday && !!todayDate && (!future || !!loose.data?.some((t) => t.plan_id !== null))
  const plan = usePlan(planEnabled ? monday : undefined)
  // The same query again, for a past week that never had a plan: its custom tasks still show.
  const unplanned = useTasks(from, to, !!monday && plan.data === null)
  const extra = loose.data ?? unplanned.data

  useEffect(() => {
    if (!valid) navigate('/week', { replace: true })
    else if (param && monday && param !== monday) navigate(`/week/${monday}`, { replace: true })
  }, [valid, param, monday, navigate])

  const error = settings.error ?? today.error ?? plan.error ?? loose.error ?? unplanned.error
  if (error)
    return (
      <ErrorNote
        error={error}
        retry={() => {
          settings.refetch()
          today.refetch()
          plan.refetch()
          loose.refetch()
          unplanned.refetch()
        }}
      />
    )
  if (!settings.data || !todayDate || !monday || (future && !loose.data) || (planEnabled && plan.data === undefined))
    return <Loading />
  const planData = planEnabled ? (plan.data ?? null) : null
  if (!planData && !extra) return <Loading />
  const tasks = planData ? planData.tasks : (extra ?? [])

  return <WeekView monday={monday} today={todayDate} connected={connected} plan={planData} tasks={tasks} />
}

function WeekView({
  monday,
  today,
  connected,
  plan,
  tasks,
}: {
  monday: string
  today: string
  connected: boolean
  plan: Plan | null
  tasks: Task[]
}) {
  const thisWeek = weekStart(today)
  const past = monday < thisWeek
  const future = monday > thisWeek
  const [confirming, setConfirming] = useState(false)
  const planNow = useRegenerate()
  const sub = plan ? PHASES[plan.phase] : !connected || future ? 'Not planned yet' : 'No plan for this week'

  return (
    <>
      <PageHeader title={weekRange(monday, today.slice(0, 4))} sub={sub}>
        <NavLinkIcon to={`/week/${addDays(monday, -7)}`} label="Previous week">
          <ChevronLeft className="size-4" />
        </NavLinkIcon>
        <NavLinkIcon to={`/week/${addDays(monday, 7)}`} label="Next week">
          <ChevronRight className="size-4" />
        </NavLinkIcon>
        <Link
          to="/week"
          aria-disabled={monday === thisWeek}
          tabIndex={monday === thisWeek ? -1 : undefined}
          className={`inline-flex min-h-9 items-center rounded-lg border border-line bg-surface px-3 text-sm font-medium hover:bg-sunken max-sm:min-h-10 ${
            monday === thisWeek ? 'pointer-events-none opacity-50' : ''
          }`}
        >
          This week
        </Link>
        {connected && (plan ? !past : monday === thisWeek) && (
          <Button className="max-sm:min-h-10" onClick={() => setConfirming(true)} aria-expanded={confirming}>
            <RotateCcw aria-hidden className="size-4" /> Regenerate
          </Button>
        )}
      </PageHeader>

      {confirming && <ConfirmRegenerate monday={monday} current={!future} close={() => setConfirming(false)} />}
      {!connected && <Setup />}
      {connected && !plan && (
        <div className="mb-6 space-y-3 text-sm text-muted">
          <p>
            {future
              ? 'lit plans a week when it starts, from your progress by then. You can also plan it now.'
              : 'This week has no plan. Plans are made from the week they start.'}
          </p>
          {future && (
            <Button className="text-ink max-sm:min-h-10" onClick={() => planNow.mutate(monday)} disabled={planNow.isPending}>
              {planNow.isPending ? 'Planning…' : 'Plan this week now'}
            </Button>
          )}
          {planNow.isError && <ErrorNote error={planNow.error} />}
        </div>
      )}
      {future && plan && (
        <p className="mb-6 text-sm text-muted">
          Planned ahead from your progress so far. Regenerate when the week starts to pick up new solves.
        </p>
      )}

      {plan && (
        <div className="mb-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <FocusList focus={plan.focus} />
          <TrackMinutes tasks={tasks} />
        </div>
      )}

      {tasks.length > 0 || !past ? (
        <Board monday={monday} today={today} tasks={tasks} />
      ) : (
        <Panel className="px-4 py-8 text-center text-sm text-muted">Nothing was planned this week.</Panel>
      )}
    </>
  )
}

function NavLinkIcon({ to, label, children }: { to: string; label: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      aria-label={label}
      title={label}
      className="grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-sunken hover:text-ink max-sm:size-10"
    >
      {children}
    </Link>
  )
}

function Setup() {
  return (
    <Panel className="mb-8 p-5">
      <h2 className="font-semibold">Connect LeetCode to plan your week</h2>
      <p className="mt-1 mb-4 text-sm text-muted">
        lit plans the week from your solved problems, so it needs your username first. Your own tasks show below.
      </p>
      <Link
        to="/settings"
        className="inline-flex min-h-9 items-center rounded-lg bg-ink px-3 text-sm font-medium text-bg hover:opacity-85"
      >
        Open settings
      </Link>
    </Panel>
  )
}

function ConfirmRegenerate({ monday, current, close }: { monday: string; current: boolean; close: () => void }) {
  const regen = useRegenerate()
  return (
    <div role="group" aria-label="Regenerate plan" className="mb-6 rounded-xl bg-sunken px-4 py-3">
      <p className="text-sm">
        Replace the unfinished planned tasks{current ? ' from today on' : ''}?{' '}
        <span className="text-muted">Done tasks and tasks you added yourself stay.</span>
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          className="max-sm:min-h-10"
          disabled={regen.isPending}
          onClick={() => regen.mutate(monday, { onSuccess: close })}
        >
          {regen.isPending ? 'Regenerating…' : 'Regenerate'}
        </Button>
        <Button variant="ghost" className="max-sm:min-h-10" onClick={close} disabled={regen.isPending}>
          Cancel
        </Button>
        {regen.isError && (
          <span role="alert" className="text-sm text-danger">
            {regen.error.message}
          </span>
        )}
      </div>
    </div>
  )
}

function FocusList({ focus }: { focus: Focus[] }) {
  return (
    <section>
      <SectionTitle>Focus this week</SectionTitle>
      {focus.length === 0 ? (
        <p className="text-sm text-muted">No focus topics this week.</p>
      ) : (
        <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {focus.map((f) => {
            const { name, detail } = splitReason(f.reason)
            return (
              <li key={`${f.track}-${f.topic_id}`} className="flex gap-2.5">
                <TrackDot color={trackColor(f.track)} className="mt-[0.45rem] size-2" />
                <div className="min-w-0">
                  <h3 className="font-medium leading-snug">{name}</h3>
                  <p className="text-sm text-muted">
                    {trackName(f.track)}
                    {detail && ` · ${detail}`}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function TrackMinutes({ tasks }: { tasks: Task[] }) {
  const rows = minutesByTrack(tasks)
  const all = totals(tasks)
  return (
    <section>
      <SectionTitle aside={all.planned > 0 && `${formatMinutes(all.done)} of ${formatMinutes(all.planned)}`}>
        Time by track
      </SectionTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Nothing planned yet.</p>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.track ?? 'personal'}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span>{trackName(r.track)}</span>
                <span className="text-muted tabular-nums">
                  {formatMinutes(r.done)} of {formatMinutes(r.planned)}
                </span>
              </div>
              <div
                role="img"
                aria-label={`${trackName(r.track)}: ${formatMinutes(r.done)} of ${formatMinutes(r.planned)} done`}
                className="mt-1 h-1.5 overflow-hidden rounded-full"
                style={{ background: `color-mix(in srgb, ${trackColor(r.track)} 18%, var(--sunken))` }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${(r.done / r.planned) * 100}%`, background: trackColor(r.track) }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* ---------- Board ---------- */

/** Starts a drag only from the card itself, not from its checkbox, link or menu. */
const fromCard = (e: SyntheticEvent) => !(e.target as Element).closest('button, a, select, input, label')

function guard<T>(activators: Activators<T>, ok: (e: SyntheticEvent) => boolean): Activators<T> {
  return activators.map((a) => ({ ...a, handler: (e, opts, ctx) => ok(e) && a.handler(e, opts, ctx) }))
}

/** Mouse and pen; touch is left to TouchSensor, which waits for a press so the page still scrolls. */
class MousePenSensor extends PointerSensor {
  static activators = guard(
    PointerSensor.activators as Activators<object>,
    (e) => (e.nativeEvent as PointerEvent).pointerType !== 'touch' && fromCard(e),
  ) as typeof PointerSensor.activators
}
class PressSensor extends TouchSensor {
  static activators = guard(TouchSensor.activators as Activators<object>, fromCard) as typeof TouchSensor.activators
}
/** Keyboard drags start only when the card itself has focus. */
class CardKeyboardSensor extends KeyboardSensor {
  static activators = guard(KeyboardSensor.activators, (e) => e.target === e.currentTarget)
}

/** Pointer position when there is one; the nearest day for keyboard drags. */
const collision: CollisionDetection = (args) => (args.pointerCoordinates ? pointerWithin(args) : closestCenter(args))

/** Arrow keys jump a whole day: left/up to the previous one, right/down to the next. */
function dayStepper(days: string[]): KeyboardCoordinateGetter {
  return (event, { context, currentCoordinates }) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.code]
    if (!step) return undefined
    event.preventDefault()
    const from = String(context.over?.id ?? context.active?.data.current?.date ?? '')
    const target = days[Math.max(0, Math.min(days.length - 1, days.indexOf(from) + step))]
    const rect = target ? context.droppableRects.get(target) : undefined
    return rect ? { x: rect.left + 8, y: rect.top + 8 } : currentCoordinates
  }
}

function Board({ monday, today, tasks }: { monday: string; today: string; tasks: Task[] }) {
  const days = useMemo(() => weekDays(monday), [monday])
  const update = useUpdateTask()
  const [activeId, setActiveId] = useState<number | null>(null)
  const byDate = useMemo(() => groupByDate(tasks), [tasks])
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])
  const active = activeId === null ? undefined : byId.get(activeId)
  const keyboard = useMemo(() => ({ coordinateGetter: dayStepper(days) }), [days])

  const sensors = useSensors(
    useSensor(MousePenSensor, { activationConstraint: { distance: 6 } }),
    useSensor(PressSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(CardKeyboardSensor, keyboard),
  )

  const move = (task: Task, date: string) => {
    const patch = moveTo(tasks, task, date)
    if (patch) update.mutate(patch)
  }

  function onDragEnd({ active: a, over }: DragEndEvent) {
    setActiveId(null)
    const task = byId.get(Number(a.id))
    if (task && over) move(task, String(over.id))
  }

  const dayName = (d: string) => formatDate(d, { weekday: 'long' })
  const title = (id: string | number) => byId.get(Number(id))?.title ?? 'task'
  const announcements: Announcements = {
    onDragStart: ({ active: a }) => `Picked up ${title(a.id)}.`,
    onDragOver: ({ active: a, over }) => (over ? `${title(a.id)} is over ${dayName(String(over.id))}.` : undefined),
    onDragEnd: ({ active: a, over }) =>
      over ? `Moved ${title(a.id)} to ${dayName(String(over.id))}.` : `${title(a.id)} was not moved.`,
    onDragCancel: ({ active: a }) => `Cancelled. ${title(a.id)} was not moved.`,
  }

  return (
    <section aria-label="Days">
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              'To move this task, press space or enter, use the arrow keys to pick a day, then press space or enter again. Press escape to cancel.',
          },
        }}
        onDragStart={({ active: a }) => setActiveId(Number(a.id))}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="grid gap-2 lg:grid-cols-7 lg:gap-1.5">
          {days.map((d) => (
            <DayColumn
              key={d}
              date={d}
              today={today}
              tasks={byDate.get(d) ?? []}
              days={days}
              activeId={activeId}
              move={move}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {active && <CardBody task={active} lifted />}
        </DragOverlay>
      </DndContext>
    </section>
  )
}

function DayColumn({
  date,
  today,
  tasks,
  days,
  activeId,
  move,
}: {
  date: string
  today: string
  tasks: Task[]
  days: string[]
  activeId: number | null
  move: (task: Task, date: string) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: date })
  const isToday = date === today
  const past = date < today
  const { planned } = totals(tasks)
  const dragging = activeId !== null
  return (
    <div
      ref={setNodeRef}
      aria-label={formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}
      role="group"
      className={`flex flex-col rounded-xl p-1.5 transition-colors lg:min-h-48 ${
        isOver ? 'bg-sunken ring-2 ring-ink/25 ring-inset' : dragging ? 'bg-sunken/60' : ''
      }`}
    >
      <div className={`flex items-center justify-between gap-2 px-1.5 pt-0.5 pb-2 ${past ? 'text-muted' : ''}`}>
        <span className="flex items-baseline gap-1.5 text-sm">
          <span className={isToday ? 'font-semibold' : 'font-medium'}>
            <span className="lg:hidden">{formatDate(date, { weekday: 'long' })}</span>
            <span className="hidden lg:inline">{formatDate(date, { weekday: 'short' })}</span>
          </span>
          <span
            className={`tabular-nums ${
              isToday ? 'rounded-md bg-ink px-1.5 font-semibold text-bg' : past ? '' : 'text-muted'
            }`}
          >
            {formatDate(date, { day: 'numeric' })}
          </span>
          {isToday && <span className="sr-only">(today)</span>}
        </span>
        {planned > 0 && <span className="text-xs text-muted tabular-nums">{formatMinutes(planned)}</span>}
      </div>
      {tasks.length > 0 ? (
        <ul className={`space-y-1.5 ${past ? 'opacity-60' : ''}`}>
          {tasks.map((t) => (
            <DraggableCard key={t.id} task={t} days={days} move={move} hidden={t.id === activeId} />
          ))}
        </ul>
      ) : (
        <p className="px-1.5 pb-1 text-xs text-muted lg:pt-1">{past ? 'Nothing' : 'Free'}</p>
      )}
    </div>
  )
}

function DraggableCard({
  task,
  days,
  move,
  hidden,
}: {
  task: Task
  days: string[]
  move: (task: Task, date: string) => void
  hidden: boolean
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({
    id: task.id,
    data: { date: task.date },
    attributes: { role: 'group', roleDescription: 'draggable task' },
  })
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      aria-label={`${task.title}, ${formatMinutes(task.est_minutes)}`}
      className={`touch-manipulation rounded-lg ${hidden ? 'opacity-30' : ''}`}
    >
      <CardBody task={task} days={days} move={move} />
    </li>
  )
}

function CardBody({
  task,
  days,
  move,
  lifted = false,
}: {
  task: Task
  days?: string[]
  move?: (task: Task, date: string) => void
  lifted?: boolean
}) {
  const done = task.status === 'done'
  const skipped = task.status === 'skipped'
  return (
    <div
      className={`flex cursor-grab gap-2 rounded-lg bg-surface py-2 pr-1 pl-2.5 lg:gap-1.5 lg:pl-2 ring-1 ring-line/70 select-none ${
        lifted ? 'cursor-grabbing shadow-lg ring-line' : 'shadow-[0_1px_2px_rgb(0_0_0/0.04)]'
      }`}
    >
      <div className="pt-px">
        <TaskCheck task={task} />
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={`text-sm leading-snug break-words lg:text-[13px] ${
            done || skipped ? 'text-muted' : ''
          } ${skipped ? 'line-through' : ''}`}
        >
          {task.title}
        </p>
        <div className="mt-0.5 flex items-center gap-1 text-xs text-muted lg:-ml-6">
          <span className="whitespace-nowrap tabular-nums">{formatMinutes(task.est_minutes)}</span>
          {skipped && <span>, skipped</span>}
          <span className="-my-2.5 -mr-0.5 ml-auto flex items-center lg:my-0">
            {task.url && (
              <a
                href={task.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${task.title}`}
                title="Open on LeetCode"
                className="grid size-10 place-items-center rounded-md hover:bg-sunken hover:text-ink lg:size-6"
              >
                <ExternalLink aria-hidden className="size-3.5" />
              </a>
            )}
            {days && move && <MoveMenu task={task} days={days} move={move} />}
          </span>
        </div>
      </div>
    </div>
  )
}

/** The non-drag way to move a task: a native select, so it works with touch, keyboard and screen readers. */
function MoveMenu({ task, days, move }: { task: Task; days: string[]; move: (task: Task, date: string) => void }) {
  return (
    <label
      title="Move to another day"
      className="relative grid size-10 place-items-center rounded-md focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-[var(--t-coding)] hover:bg-sunken hover:text-ink lg:size-6"
    >
      <ArrowRightLeft aria-hidden className="size-3.5" />
      <select
        aria-label={`Move ${task.title} to`}
        value={task.date}
        onChange={(e) => move(task, e.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {days.map((d) => (
          <option key={d} value={d}>
            {formatDate(d, { weekday: 'long', month: 'short', day: 'numeric' })}
            {d === task.date ? ' (current)' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}
