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
import { ArrowRightLeft, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode, type SyntheticEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { usePlan, useRegenerate, useSettings, useTasks, useToday, useUpdateTask } from '../api/hooks'
import type { Focus, Plan, Task } from '../api/types'
import { PlanWeekButton } from '../components/PlanWeekButton'
import { TaskChip } from '../components/TaskChip'
import { TaskCheck } from '../components/TaskRow'
import { Button, ErrorNote, Loading, PageHeader, SectionTitle, TrackDot } from '../components/ui'
import { isPlanned } from '../lib/calendar'
import { addDays, formatDate, formatMinutes, weekDays, weekStart } from '../lib/dates'
import { groupByDate, minutesByTrack, totals } from '../lib/tasks'
import { PHASES, trackColor, trackName } from '../lib/tracks'
import { isDate, moveTo, splitReason, weekName, weekRange } from '../lib/week'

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
  const planEnabled = connected && valid && !!monday && !!todayDate && (!future || (!!loose.data && isPlanned(loose.data)))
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
      <div className="p-4 md:p-6">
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
      </div>
    )
  if (!settings.data || !todayDate || !monday || (future && !loose.data) || (planEnabled && plan.data === undefined))
    return <Loading />
  const planData = planEnabled ? (plan.data ?? null) : null
  if (!planData && !extra) return <Loading />
  const tasks = planData ? planData.tasks : (extra ?? [])

  return <WeekView monday={monday} today={todayDate} connected={connected} plan={planData} tasks={tasks} />
}

/** A full-width strip under the header, for notes and confirmations. */
const strip = 'border-b border-line bg-sunken px-4 py-2.5 text-sm md:px-6'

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
  const sub = plan ? PHASES[plan.phase] : !connected || future ? 'Not planned yet' : 'No plan for this week'

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title={weekRange(monday, today.slice(0, 4))} sub={sub}>
        <NavLinkIcon to={`/week/${addDays(monday, -7)}`} label="Previous week">
          <ChevronLeft className="size-4" />
        </NavLinkIcon>
        <Link
          to="/week"
          aria-disabled={monday === thisWeek}
          tabIndex={monday === thisWeek ? -1 : undefined}
          className={`inline-flex min-h-9 items-center rounded-md border border-line bg-surface px-3 text-sm font-medium hover:bg-sunken max-sm:min-h-10 ${
            monday === thisWeek ? 'pointer-events-none opacity-50' : ''
          }`}
        >
          This week
        </Link>
        <NavLinkIcon to={`/week/${addDays(monday, 7)}`} label="Next week">
          <ChevronRight className="size-4" />
        </NavLinkIcon>
        {connected && (plan ? !past : monday === thisWeek) && (
          <Button
            variant="primary"
            className="max-sm:min-h-10"
            onClick={() => setConfirming(true)}
            aria-expanded={confirming}
          >
            <RotateCcw aria-hidden className="size-4" /> Regenerate
          </Button>
        )}
      </PageHeader>

      {confirming && <ConfirmRegenerate monday={monday} current={!future} close={() => setConfirming(false)} />}
      {!connected && <Setup />}
      {connected && !plan && (
        <div className={`${strip} flex flex-wrap items-center gap-x-4 gap-y-2`}>
          <p className="text-muted">
            {future
              ? 'lit plans a week when it starts, from your progress by then. You can also plan it now.'
              : 'This week has no plan. Plans are made from the week they start.'}
          </p>
          {future && <PlanWeekButton mondays={[monday]} label="Plan this week now" />}
        </div>
      )}
      {future && plan && (
        <p className={`${strip} text-muted`}>
          Planned ahead from your progress so far. Regenerate when the week starts to pick up new solves.
        </p>
      )}

      {plan && (
        <div className="ruled border-b border-line lg:grid-cols-[minmax(0,1fr)_18rem]">
          <FocusList focus={plan.focus} />
          <TrackMinutes tasks={tasks} />
        </div>
      )}

      <div className="flex flex-1 flex-col gap-3 p-3 md:p-4">
        {tasks.length > 0 || !past ? (
          <Board monday={monday} today={today} tasks={tasks} />
        ) : (
          <p className="rounded-md border border-line bg-surface px-4 py-6 text-center text-sm text-muted">
            Nothing was planned this week.
          </p>
        )}
        <Ahead monday={addDays(monday, 7)} thisWeek={thisWeek} connected={connected} />
      </div>
    </div>
  )
}

function NavLinkIcon({ to, label, children }: { to: string; label: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      aria-label={label}
      title={label}
      className="grid size-9 shrink-0 place-items-center rounded-md border border-line bg-surface text-muted transition-colors hover:bg-sunken hover:text-ink max-sm:size-10"
    >
      {children}
    </Link>
  )
}

function Setup() {
  return (
    <div className={`${strip} flex flex-wrap items-center gap-x-4 gap-y-2`}>
      <div>
        <h2 className="font-sans text-sm font-semibold tracking-normal">Connect LeetCode to plan your week</h2>
        <p className="text-muted">lit plans the week from your solved problems. Your own tasks show below.</p>
      </div>
      <Link
        to="/settings"
        className="inline-flex min-h-9 items-center rounded-md bg-ink px-3 text-sm font-medium text-bg hover:opacity-85 max-sm:min-h-10"
      >
        Open settings
      </Link>
    </div>
  )
}

function ConfirmRegenerate({ monday, current, close }: { monday: string; current: boolean; close: () => void }) {
  const regen = useRegenerate()
  return (
    <div role="group" aria-label="Regenerate plan" className={`${strip} flex flex-wrap items-center gap-x-4 gap-y-2`}>
      <p>
        Replace the unfinished planned tasks{current ? ' from today on' : ''}?{' '}
        <span className="text-muted">Done tasks and tasks you added yourself stay.</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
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
  if (focus.length === 0) return <p className="px-4 py-2.5 text-sm text-muted md:px-6">No focus topics this week.</p>
  // Flex rather than grid: wrapped rows stretch to the edge, so no empty cell shows the rule colour.
  return (
    <div>
      <ul aria-label="Focus this week" className="flex h-full flex-wrap gap-px bg-line">
        {focus.map((f) => {
          const { name, detail } = splitReason(f.reason)
          return (
            <li key={`${f.track}-${f.topic_id}`} className="flex min-w-0 flex-1 basis-40 gap-2 bg-surface px-4 py-2.5 md:px-5">
              <TrackDot color={trackColor(f.track)} className="mt-[0.4rem] size-2 rounded-[2px]" />
              <div className="min-w-0">
                <h3 className="text-sm leading-snug font-semibold">{name}</h3>
                <p className="text-xs text-muted" title={detail.replaceAll(' · ', ', ')}>
                  {trackName(f.track)}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function TrackMinutes({ tasks }: { tasks: Task[] }) {
  const rows = minutesByTrack(tasks)
  if (rows.length === 0) return <p className="px-4 py-2.5 text-sm text-muted md:px-5">Nothing planned yet.</p>
  return (
    <section aria-label="Time by track" className="px-4 py-2.5 md:px-5">
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.track ?? 'personal'} className="grid grid-cols-[6.5rem_1fr_3.25rem] items-center gap-2.5 text-[13px]">
            <span className="truncate">{trackName(r.track)}</span>
            <span
              role="img"
              aria-label={`${trackName(r.track)}: ${formatMinutes(r.done)} of ${formatMinutes(r.planned)} done`}
              className="h-1.5 overflow-hidden rounded-[2px]"
              style={{ background: `color-mix(in srgb, ${trackColor(r.track)} 18%, var(--surface))` }}
            >
              <span
                className="block h-full transition-[width] duration-300"
                style={{ width: `${(r.done / r.planned) * 100}%`, background: trackColor(r.track) }}
              />
            </span>
            <span className="text-right text-muted tabular-nums">{formatMinutes(r.planned)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ---------- The weeks after ---------- */

/** Next week, and the week after only when asked for. */
function Ahead({ monday, thisWeek, connected }: { monday: string; thisWeek: string; connected: boolean }) {
  const [more, setMore] = useState(false)
  const after = addDays(monday, 7)
  return (
    <>
      <Preview monday={monday} thisWeek={thisWeek} connected={connected} />
      {more && <Preview monday={after} thisWeek={thisWeek} connected={connected} />}
      <Button
        variant="ghost"
        className="self-start max-sm:min-h-10"
        aria-expanded={more}
        onClick={() => setMore(!more)}
      >
        <ChevronDown aria-hidden className={`size-4 transition-transform ${more ? 'rotate-180' : ''}`} />
        {more ? 'Hide the week after' : 'Show the week after'}
      </Button>
    </>
  )
}

/** A week at a glance. Reads its tasks only, so looking never creates the week's plan. */
function Preview({ monday, thisWeek, connected }: { monday: string; thisWeek: string; connected: boolean }) {
  const query = useTasks(monday, addDays(monday, 6))
  const all = query.data ?? []
  const shown = all.filter((t) => t.status !== 'skipped')
  const byDate = groupByDate(shown)
  const days = weekDays(monday)
  const total = totals(shown).planned
  const name = weekName(monday, thisWeek)
  const unplanned = connected && monday > thisWeek && !!query.data && !isPlanned(all)

  return (
    <section className="overflow-hidden rounded-md border border-line bg-surface">
      <SectionTitle aside={total > 0 && `${formatMinutes(total)} planned`}>
        <Link to={`/week/${monday}`} className="hover:underline">
          {name}
        </Link>
        {name !== weekRange(monday, thisWeek.slice(0, 4)) && (
          <span className="ml-2.5 inline-block font-sans text-sm whitespace-nowrap tracking-normal text-muted">{weekRange(monday, thisWeek.slice(0, 4))}</span>
        )}
      </SectionTitle>
      {query.isError ? (
        <div className="p-3">
          <ErrorNote error={query.error} retry={() => query.refetch()} />
        </div>
      ) : !query.data ? (
        <p role="status" className="px-4 py-3 text-sm text-muted">
          Loading…
        </p>
      ) : (
        <>
          {unplanned && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2 text-sm md:px-5">
              <span className="text-muted">Not planned yet</span>
              <PlanWeekButton mondays={[monday]} />
            </div>
          )}
          {(shown.length > 0 || !unplanned) && (
            <>
              <div className="hidden gap-px bg-line sm:grid sm:grid-cols-7">
                {days.map((d) => {
                  const ts = byDate.get(d) ?? []
                  return (
                    <div key={d} className="min-w-0 space-y-0.5 bg-surface px-2 pt-1.5 pb-2">
                      <p className="text-xs text-muted">{formatDate(d, { weekday: 'short' })} {Number(d.slice(8))}</p>
                      {ts.slice(0, ts.length > 3 ? 2 : 3).map((t) => (
                        <TaskChip key={t.id} task={t} />
                      ))}
                      {ts.length > 3 && <p className="text-xs text-muted">+{ts.length - 2} more</p>}
                    </div>
                  )
                })}
              </div>
              <ul className="divide-y divide-line sm:hidden">
                {days
                  .filter((d) => byDate.has(d))
                  .map((d) => (
                    <li key={d} className="flex gap-3 px-4 py-2 text-sm">
                      <span className="w-14 shrink-0 text-muted">{formatDate(d, { weekday: 'short' })} {Number(d.slice(8))}</span>
                      <ul className="min-w-0 space-y-0.5">
                        {(byDate.get(d) ?? []).map((t) => (
                          <li key={t.id} className={`flex items-baseline gap-2 ${t.status === 'done' ? 'text-muted line-through' : ''}`}>
                            <TrackDot color={trackColor(t.track)} className="size-2 rounded-[2px]" />
                            <span className="min-w-0">{t.title}</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                {shown.length === 0 && <li className="px-4 py-2 text-sm text-muted">Nothing planned</li>}
              </ul>
            </>
          )}
        </>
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
    <section aria-label="Days" className="flex flex-1 flex-col overflow-hidden rounded-md border border-line">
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
        <div className="grid flex-1 gap-px bg-line lg:min-h-[26rem] lg:grid-cols-7">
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
        <DragOverlay dropAnimation={null}>{active && <CardBody task={active} lifted />}</DragOverlay>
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
  return (
    <div
      ref={setNodeRef}
      aria-label={formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}
      role="group"
      className="flex min-w-0 flex-col bg-surface"
    >
      <div
        className={`flex items-baseline gap-1.5 px-3 py-1.5 ${tasks.length > 0 ? 'border-b border-line' : 'lg:border-b lg:border-line'} ${isToday ? 'bg-ink text-bg' : 'bg-sunken'}`}
      >
        <span className="text-sm font-semibold">
          <span className="lg:hidden">{formatDate(date, { weekday: 'long' })}</span>
          <span className="hidden lg:inline">{formatDate(date, { weekday: 'short' })}</span>
        </span>
        <span className="font-serif text-xl leading-none tabular-nums">{formatDate(date, { day: 'numeric' })}</span>
        {isToday && <span className="sr-only">(today)</span>}
        {planned > 0 && (
          <span className={`ml-auto text-xs tabular-nums ${isToday ? 'opacity-80' : 'text-muted'}`}>
            {formatMinutes(planned)}
          </span>
        )}
        {tasks.length === 0 && (
          <span className={`ml-auto text-sm lg:hidden ${isToday ? 'opacity-80' : 'text-muted'}`}>Free</span>
        )}
      </div>
      <div
        className={`flex-1 p-1.5 transition-colors lg:p-2 ${tasks.length === 0 ? 'max-lg:hidden' : ''} ${
          isOver ? 'bg-band ring-2 ring-ink/25 ring-inset' : isToday ? 'bg-now' : past ? 'bg-sunken' : ''
        }`}
      >
        {tasks.length > 0 ? (
          <ul className="space-y-1.5">
            {tasks.map((t) => (
              <DraggableCard key={t.id} task={t} days={days} move={move} hidden={t.id === activeId} />
            ))}
          </ul>
        ) : (
          <p className="px-1.5 py-0.5 text-sm text-muted max-lg:hidden">Free</p>
        )}
      </div>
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
      aria-label={`${task.title}, ${trackName(task.track)}, ${formatMinutes(task.est_minutes)}`}
      className={`touch-manipulation rounded-[4px] ${hidden ? 'opacity-30' : ''}`}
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
      title={trackName(task.track)}
      className={`flex cursor-grab gap-2 rounded-[4px] border border-l-[3px] border-line bg-surface py-1.5 pr-1 pl-2 select-none lg:gap-1.5 ${
        lifted ? 'cursor-grabbing shadow-lg' : ''
      }`}
      style={{ borderLeftColor: trackColor(task.track) }}
    >
      <div className="pt-px">
        <TaskCheck task={task} />
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={`text-sm leading-snug break-words lg:text-[13px] ${
            done || skipped ? 'text-muted line-through' : 'font-medium'
          }`}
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
