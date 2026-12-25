import { ArrowRight, Check, ChevronDown, ExternalLink, Pencil, SkipForward, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useDeleteTask, useNext, usePlan, useRecap, useSettings, useShortDay, useToday, useUndoShortDay, useUpdateTask } from '../api/hooks'
import type { Task, Today as TodayData } from '../api/types'
import { AddTask } from '../components/AddTask'
import { DuneScene } from '../components/Dunes'
import { SyncStatus } from '../components/SyncStatus'
import { TaskEditor, TaskRow } from '../components/TaskRow'
import { Button, ErrorNote, IconButton, Loading, SectionTitle, TrackDot } from '../components/ui'
import { formatDate, formatMinutes, weekStart } from '../lib/dates'
import { plural, recapWeek } from '../lib/journey'
import { byOrder, groupByDate, totals } from '../lib/tasks'
import { trackColor, trackName } from '../lib/tracks'

/** One thing at a time: the next task is big, the rest are a short list, everything else stays folded. */
export function Today() {
  const settings = useSettings()
  const connected = !!settings.data?.leetcode_username
  const today = useToday(connected)
  const plan = usePlan(connected && today.data ? weekStart(today.data.date) : undefined)
  const short = useShortDay()
  const undoShort = useUndoShortDay()
  if (settings.isError || today.isError)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote error={settings.error ?? today.error} retry={() => { settings.refetch(); today.refetch() }} />
      </div>
    )
  if (!settings.data || !today.data) return <Loading />
  const d = today.data
  const tasks = [...d.tasks].sort(byOrder)
  const todo = tasks.filter((t) => t.status === 'todo')
  const [now, ...later] = todo
  // Only planned work moves; tasks you added yourself stay on the day you chose.
  const canShorten = todo.some((t) => t.plan_id !== null && t.kind !== 'custom')
  // Once the short task is finished there is nothing to take back.
  const undo = short.data && todo.some((t) => t.id === short.data.task_id) ? short.data : undefined
  const rest = [...later, ...tasks.filter((t) => t.status !== 'todo')]
  const day = totals(tasks)
  const week = totals(plan.data?.tasks ?? [])
  const ahead = (plan.data?.tasks ?? []).filter((t) => t.date > d.date && t.status !== 'skipped')

  return (
    <div className="flex flex-1 flex-col">
      <div className="grid min-h-64 flex-1 md:min-h-72">
        <DuneScene day={share(day)} week={share(week)}>
          <div className="px-4 pt-5 md:px-8 md:pt-7">
            <h1 className="text-4xl leading-none md:text-6xl">
              {formatDate(d.date, { weekday: 'long' })},<br />
              {formatDate(d.date, { month: 'long', day: 'numeric' })}
            </h1>
            <p className="mt-3">
              {summary(d, todo, connected)}
              {d.days_until_contest !== null && d.days_until_contest >= 0 && (
                <span className="block text-sm md:hidden">
                  {d.days_until_contest === 0
                    ? 'The contest is today.'
                    : `${d.days_until_contest} ${d.days_until_contest === 1 ? 'day' : 'days'} to the contest.`}
                </span>
              )}
            </p>
            {week.planned > 0 && (
              <p className="sr-only">
                {formatMinutes(week.done)} of {formatMinutes(week.planned)} done this week
              </p>
            )}
          </div>
          <Link
            to="/progress?tab=journey"
            className="absolute right-2 bottom-1 inline-flex min-h-10 items-center px-2 text-sm text-on-dune hover:underline md:right-6"
          >
            Your journey
          </Link>
        </DuneScene>
      </div>
      {d.last_sync?.status === 'error' && connected && (
        <p role="status" className="border-b border-line bg-surface px-4 py-2.5 text-sm md:px-8">
          <strong className="font-medium">Last LeetCode sync failed.</strong>{' '}
          <span className="text-muted">You’re seeing the last saved data. {d.last_sync.error}</span>
        </p>
      )}
      {undo && (
        <p role="status" className="flex flex-wrap items-center gap-x-3 border-b border-line bg-now px-4 py-1 text-sm md:px-8">
          {plural(undo.moved.length, 'task')} moved to {undo.moved.length === 1 ? 'a later day' : 'later days'}. Five minutes still counts.
          <Button variant="ghost" className="-mx-3 text-ink underline sm:mx-0" disabled={undoShort.isPending} onClick={() => undoShort.mutate(undo, { onSuccess: () => short.reset() })}>
            Undo
          </Button>
          {undoShort.isError && <span className="text-danger">{undoShort.error.message}</span>}
        </p>
      )}
      <div className={`ruled ${rest.length > 0 ? 'lg:grid-cols-[1.1fr_1fr]' : ''}`}>
        <section className="flex flex-col justify-center px-4 py-6 md:px-8 md:py-8">
          {!connected && !now ? <Setup /> : now ? (
            <>
              <UpNext key={now.id} task={now} />
              {canShorten && (
                <p className="mt-3 text-sm text-muted">
                  <button
                    type="button"
                    disabled={short.isPending}
                    onClick={() => short.mutate()}
                    className="min-h-10 text-left underline underline-offset-2 hover:text-ink disabled:opacity-50"
                  >
                    {short.isPending ? 'Making room…' : 'Short on time? Do five minutes instead'}
                  </button>
                  {short.isError && <span role="alert" className="block text-danger">{short.error.message}</span>}
                </p>
              )}
            </>
          ) : <AllDone any={day.done > 0} />}
        </section>
        {rest.length > 0 && (
          <section>
            <SectionTitle aside={`${tasks.length - todo.length} of ${tasks.length} finished`}>
              {later.length > 0 ? 'After that' : 'Finished'}
            </SectionTitle>
            <ul className="divide-y divide-line">
              {rest.map((t) => (
                <TaskRow key={t.id} task={t} editable />
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="border-t border-line bg-surface">
        <RecapRow today={d.date} />
        {ahead.length > 0 && (
          <Fold title="Rest of the week" aside={`${formatMinutes(totals(ahead).planned)} planned`}>
            <Ahead tasks={ahead} />
          </Fold>
        )}
        {connected && now && <PickFold skip={tasks.map((t) => t.ref)} />}
        <Fold title="Add a task">
          <div className="px-4 pb-4 md:px-8">
            <AddTask date={d.date} />
          </div>
        </Fold>
        {connected && (
          <div className="border-t border-line px-4 py-1.5 md:hidden">
            <SyncStatus last={d.last_sync} />
          </div>
        )}
      </div>
    </div>
  )
}

const share = ({ planned, done }: { planned: number; done: number }) => (planned ? done / planned : 0)

function summary(d: TodayData, todo: Task[], connected: boolean) {
  const streak = d.streak > 1 ? ` ${d.streak} days in a row.` : ''
  if (!connected && !d.tasks.length) return 'Let’s set up your first week.'
  if (!d.tasks.length) return `Nothing planned today.${streak}`
  if (!todo.length) return `All done for today.${streak}`
  return `${todo.length} ${todo.length === 1 ? 'task' : 'tasks'}, about ${formatMinutes(totals(todo).planned)}.${streak}`
}

const linkButton =
  'inline-flex min-h-10 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-medium text-bg hover:opacity-85'

function UpNext({ task }: { task: Task }) {
  const update = useUpdateTask()
  const remove = useDeleteTask()
  const [editing, setEditing] = useState(false)
  if (editing)
    return (
      <ul className="-mx-4">
        <TaskEditor task={task} close={() => setEditing(false)} />
      </ul>
    )
  return (
    <>
      <p className="flex items-center gap-2 text-sm text-muted">
        <TrackDot color={trackColor(task.track)} />
        {trackName(task.track)}, {formatMinutes(task.est_minutes)}
      </p>
      <h2 className="mt-1.5 text-3xl leading-tight md:text-4xl">{task.title}</h2>
      <div className="mt-5 flex flex-wrap gap-2">
        {task.url && (
          <a href={task.url} target="_blank" rel="noreferrer" className={linkButton}>
            Start <ExternalLink aria-hidden className="size-4" />
          </a>
        )}
        <Button
          variant={task.url ? 'secondary' : 'primary'}
          className="min-h-10"
          onClick={() => update.mutate({ id: task.id, status: 'done' })}
        >
          <Check aria-hidden className="size-4" /> Done
        </Button>
        {task.kind === 'custom' ? (
          <Button variant="ghost" className="min-h-10" onClick={() => remove.mutate(task.id)}>
            <Trash2 aria-hidden className="size-4" /> Delete
          </Button>
        ) : (
          <Button
            variant="ghost"
            className="min-h-10"
            onClick={() => update.mutate({ id: task.id, status: 'skipped' })}
          >
            <SkipForward aria-hidden className="size-4" /> Skip
          </Button>
        )}
        <IconButton label={`Edit ${task.title}`} className="size-10" onClick={() => setEditing(true)}>
          <Pencil className="size-4" />
        </IconButton>
      </div>
    </>
  )
}

/** On Sunday and Monday, a way into the week's recap. A quiet week isn't pointed out. */
function RecapRow({ today }: { today: string }) {
  const recap = useRecap(recapWeek(today)).data
  if (!recap || (!recap.tasks_done && !recap.problems.length)) return null
  return (
    <Link
      to={`/recap/${recap.week_start}`}
      className="flex min-h-12 items-center gap-2 border-b border-line bg-now px-4 text-sm font-medium hover:bg-band md:px-8"
    >
      {recap.over ? 'See how last week went' : 'See how your week went'}
      <ArrowRight aria-hidden className="ml-auto size-4" />
    </Link>
  )
}

/** Nothing left: one optional extra problem, only if asked for. */
function AllDone({ any }: { any: boolean }) {
  const [more, setMore] = useState(false)
  const next = useNext(more)
  const pick = next.data?.[0]
  return (
    <>
      <h2 className="text-3xl md:text-4xl">{any ? 'That’s today done' : 'A free day'}</h2>
      <p className="mt-1.5 text-muted">
        {any ? 'Rest up. The dunes will be here tomorrow.' : 'Take it off, or get a little ahead.'}
      </p>
      <div className="mt-5">
        {!more && <Button onClick={() => setMore(true)}>Give me one more</Button>}
        {more && next.isPending && <p className="text-sm text-muted">Finding one…</p>}
        {next.isError && <ErrorNote error={next.error} retry={() => next.refetch()} />}
        {more && next.data && !pick && <p className="text-sm text-muted">No picks yet. Sync LeetCode first.</p>}
        {pick && (
          <a href={pick.url} target="_blank" rel="noreferrer" className={linkButton}>
            {pick.title} <ExternalLink aria-hidden className="size-4" />
          </a>
        )}
        {pick && <p className="mt-2 text-sm text-muted">{pick.difficulty}. {pick.reason}</p>}
      </div>
    </>
  )
}

/** Problems worth doing that aren't on today's list (`skip`), fetched only when opened. */
function PickFold({ skip }: { skip: (string | null)[] }) {
  const [open, setOpen] = useState(false)
  const next = useNext(open)
  const picks = next.data?.filter((p) => !skip.includes(p.slug))
  return (
    <Fold title="Do a different problem" onToggle={setOpen}>
      <div className="px-4 pb-4 md:px-8">
        {next.isError && <ErrorNote error={next.error} retry={() => next.refetch()} />}
        {next.isPending && <p className="text-sm text-muted">Finding some…</p>}
        {picks?.length === 0 && <p className="text-sm text-muted">Nothing beyond today’s list yet.</p>}
        <ul className="grid gap-x-8 gap-y-2 md:grid-cols-3">
          {picks?.map((p) => (
            <li key={p.slug} className="text-sm">
              <a href={p.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                {p.title} <ExternalLink aria-hidden className="inline size-3 text-muted" />
              </a>
              <span className="block text-muted">
                {p.difficulty}, {p.reason.split(':')[0]}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Fold>
  )
}

function Fold({
  title,
  aside,
  onToggle,
  children,
}: {
  title: string
  aside?: string
  onToggle?: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <details onToggle={(e) => onToggle?.(e.currentTarget.open)} className="group border-t border-line first:border-t-0">
      <summary className="flex min-h-11 list-none items-center gap-2 px-4 text-sm font-medium hover:bg-sunken md:px-8 [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden className="size-4 -rotate-90 text-muted transition-transform group-open:rotate-0" />
        {title}
        {aside && <span className="ml-auto font-normal text-muted">{aside}</span>}
      </summary>
      {children}
    </details>
  )
}

function Ahead({ tasks }: { tasks: Task[] }) {
  return (
    <ul className="px-4 pb-4 md:px-8">
      {[...groupByDate(tasks)].sort(([a], [b]) => a.localeCompare(b)).map(([date, ts]) => (
        <li key={date} className="flex gap-4 py-1.5 text-sm">
          <span className="w-10 shrink-0 font-medium">{formatDate(date, { weekday: 'short' })}</span>
          <ul className="min-w-0">
            {ts.map((t) => (
              <li key={t.id} className="flex items-baseline gap-2">
                <TrackDot color={trackColor(t.track)} className="size-2" />
                <span className="min-w-0">{t.title}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
      <li className="pt-1.5 text-sm">
        <Link to="/week" className="underline underline-offset-2">Open the week</Link>
      </li>
    </ul>
  )
}

function Setup() {
  return (
    <>
      <h2 className="text-3xl">Connect LeetCode to get your first plan</h2>
      <p className="mt-1.5 mb-5 text-muted">
        Add your username, weekly hours and contest date. lit builds the week around them.
      </p>
      <Link to="/settings" className={`${linkButton} self-start`}>
        Open settings
      </Link>
    </>
  )
}
