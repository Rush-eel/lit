import { Check, ChevronDown, ExternalLink, Pencil, SkipForward, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useDeleteTask, useNext, usePlan, useSettings, useShortDay, useToday, useUndoShortDay, useUpdateTask } from '../api/hooks'
import type { Task, Today as TodayData } from '../api/types'
import { AddTask } from '../components/AddTask'
import { DuneScene } from '../components/Dunes'
import { JournalPrompt } from '../components/JournalPrompt'
import { TaskEditor, TaskRow } from '../components/TaskRow'
import { Button, ErrorNote, IconButton, linkButton, Loading, SectionTitle, TrackDot } from '../components/ui'
import { formatDate, formatMinutes, weekStart } from '../lib/dates'
import { isReview } from '../lib/journal'
import { plural } from '../lib/journey'
import { byOrder, challengeOpen, groupByDate, totals } from '../lib/tasks'
import { trackColor, trackName } from '../lib/tracks'

/** One thing at a time: the next task is big, the rest are a short list, everything else stays folded. */
export function Today() {
  const settings = useSettings()
  const connected = !!settings.data?.leetcode_username
  const today = useToday(connected)
  const plan = usePlan(connected && today.data ? weekStart(today.data.date) : undefined)
  const short = useShortDay()
  const undoShort = useUndoShortDay()
  const [extra, setExtra] = useState<string>()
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

  const extras: Extra[] = [
    ahead.length > 0 && {
      id: 'week',
      title: 'Rest of the week',
      aside: formatMinutes(totals(ahead).planned),
      body: <Ahead tasks={ahead} />,
    },
    connected && now && {
      id: 'picks',
      title: 'Do a different problem',
      body: <Picks skip={tasks.map((t) => t.ref)} />,
    },
    { id: 'add', title: 'Add a task', body: <AddTask date={d.date} /> },
  ].filter((x) => !!x)
  const open = extras.find((x) => x.id === extra)

  return (
    <>
      {/* One screen tall whatever is open below it, so opening something never moves any of this. */}
      <div className="flex min-h-[calc(100dvh-3.75rem-env(safe-area-inset-bottom))] flex-col md:min-h-dvh">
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
      <JournalPrompt tasks={d.tasks} />
      <div className={`ruled ${rest.length > 0 ? 'lg:grid-cols-[1.1fr_1fr]' : ''}`}>
        <section className="flex flex-col justify-center px-4 py-6 md:px-8 md:py-8">
          {!connected && !tasks.length ? <Setup /> : now ? (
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
          ) : <AllDone any={day.done > 0} play={challengeOpen(tasks, connected)} />}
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
        <ExtrasMenu items={extras} open={open?.id} onPick={setExtra} />
      </div>
      {open && <ExtrasPanel key={open.id} title={open.title}>{open.body}</ExtrasPanel>}
    </>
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
      {isReview(task) && (
        <p className="mt-3 text-sm text-muted">
          Try it from memory first.{' '}
          <Link to={`/journal/${task.ref}`} className="inline-flex min-h-10 items-center underline underline-offset-2 hover:text-ink">
            Then check your notes
          </Link>
        </p>
      )}
    </>
  )
}

/** Nothing left: one optional extra problem, only if asked for. */
function AllDone({ any, play }: { any: boolean; play: boolean }) {
  const [more, setMore] = useState(false)
  const next = useNext(more)
  const pick = next.data?.[0]
  return (
    <>
      <h2 className="text-3xl md:text-4xl">{any ? 'That’s today done' : 'A free day'}</h2>
      <p className="mt-1.5 text-muted">
        {any ? 'Rest up. The dunes will be here tomorrow.' : 'Take it off, or get a little ahead.'}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {play && (
          <Link to="/play" className={linkButton}>
            Play today’s challenge
          </Link>
        )}
        {!more && <Button className="min-h-10" onClick={() => setMore(true)}>Give me one more</Button>}
        {more && next.isPending && <p className="text-sm text-muted">Finding one…</p>}
        {next.isError && <ErrorNote error={next.error} retry={() => next.refetch()} />}
        {more && next.data && !pick && <p className="text-sm text-muted">No picks yet. Sync LeetCode first.</p>}
        {pick && (
          <a href={pick.url} target="_blank" rel="noreferrer" className={linkButton}>
            {pick.title} <ExternalLink aria-hidden className="size-4" />
          </a>
        )}
        {pick && <p className="w-full text-sm text-muted">{pick.difficulty}. {pick.reason}</p>}
      </div>
    </>
  )
}

interface Extra {
  id: string
  title: string
  aside?: string
  body: ReactNode
}

/** A menu that stays put at the foot of the screen. What you pick opens below it, and the page scrolls. */
function ExtrasMenu({ items, open, onPick }: { items: Extra[]; open?: string; onPick: (id?: string) => void }) {
  return (
    <div className="ruled border-t border-line md:auto-cols-fr md:grid-flow-col">
      {items.map((x) => {
        const on = x.id === open
        return (
          <button
            key={x.id}
            type="button"
            aria-expanded={on}
            aria-controls={on ? 'today-extra' : undefined}
            onClick={() => onPick(on ? undefined : x.id)}
            className={`flex min-h-11 items-center gap-2 px-4 text-left text-sm font-medium md:first:pl-8 ${on ? 'bg-now' : 'hover:bg-sunken'}`}
          >
            <ChevronDown aria-hidden className={`size-4 text-muted transition-transform ${on ? '' : '-rotate-90'}`} />
            {x.title}
            {x.aside && <span className="ml-auto font-normal text-muted">{x.aside}</span>}
          </button>
        )
      })}
    </div>
  )
}

function ExtrasPanel({ title, children }: { title: string; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    panel.current?.scrollIntoView?.({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })
  }, [])
  return (
    <div
      ref={panel}
      id="today-extra"
      role="region"
      aria-label={title}
      className="min-h-52 scroll-mb-[calc(3.75rem+env(safe-area-inset-bottom))] border-t border-line bg-surface px-4 py-4 md:scroll-mb-0 md:px-8"
    >
      {children}
    </div>
  )
}

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true

/** Problems worth doing that aren't on today's list (`skip`), fetched only when opened. */
function Picks({ skip }: { skip: (string | null)[] }) {
  const next = useNext(true)
  const picks = next.data?.filter((p) => !skip.includes(p.slug))
  return (
    <>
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
    </>
  )
}

function Ahead({ tasks }: { tasks: Task[] }) {
  return (
    <ul>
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
