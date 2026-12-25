import { RefreshCw } from 'lucide-react'
import { Link } from 'react-router'
import { useNext, useSettings, useSync, useToday } from '../api/hooks'
import type { SyncRun, Today as TodayData } from '../api/types'
import { AddTask } from '../components/AddTask'
import { TaskRow } from '../components/TaskRow'
import { TimeBar } from '../components/TimeBar'
import { Button, ErrorNote, Loading, PageHeader, Panel, SectionTitle } from '../components/ui'
import { formatDate, formatMinutes, timeAgo } from '../lib/dates'
import { byOrder, totals } from '../lib/tasks'
import { PHASES } from '../lib/tracks'

export function Today() {
  const settings = useSettings()
  const connected = !!settings.data?.leetcode_username
  const today = useToday(connected)
  if (settings.isError || today.isError)
    return <ErrorNote error={settings.error ?? today.error} retry={() => { settings.refetch(); today.refetch() }} />
  if (!settings.data || !today.data) return <Loading />
  const d = today.data
  const tasks = [...d.tasks].sort(byOrder)
  const { planned, done } = totals(tasks)

  return (
    <>
      <PageHeader title={formatDate(d.date, { weekday: 'long', month: 'long', day: 'numeric' })} sub={phaseLine(d)} />
      {d.last_sync?.status === 'error' && connected && (
        <p role="status" className="mb-5 rounded-lg border border-line bg-surface px-4 py-3 text-sm">
          <strong className="font-medium">Last LeetCode sync failed.</strong>{' '}
          <span className="text-muted">You’re seeing the last saved data. {d.last_sync.error}</span>
        </p>
      )}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-4">
          {!connected && <Setup />}
          {planned > 0 && (
            <div>
              <div className="mb-2 flex items-baseline justify-between text-sm">
                <span className="font-medium">
                  {done >= planned ? 'All done for today' : `${formatMinutes(planned - done)} left`}
                </span>
                <span className="text-muted">
                  {formatMinutes(done)} of {formatMinutes(planned)}
                </span>
              </div>
              <TimeBar tasks={tasks} />
            </div>
          )}
          {tasks.length > 0 ? (
            <Panel>
              <ul className="divide-y divide-line">
                {tasks.map((t) => (
                  <TaskRow key={t.id} task={t} editable />
                ))}
              </ul>
            </Panel>
          ) : (
            connected && (
              <Panel className="px-4 py-8 text-center text-sm text-muted">
                Nothing planned today. Add a task below or pick a problem to get ahead.
              </Panel>
            )
          )}
          <AddTask date={d.date} />
        </div>
        <aside className="space-y-8">
          <Streak days={d.streak} />
          {connected && <NextPicks />}
          {connected && <SyncStatus last={d.last_sync} />}
        </aside>
      </div>
    </>
  )
}

function phaseLine(d: TodayData) {
  const n = d.days_until_contest
  if (n === null) return PHASES[d.phase]
  return `${PHASES[d.phase]}, ${n === 0 ? 'contest is today' : `${n} day${n === 1 ? '' : 's'} to the contest`}`
}

function Setup() {
  return (
    <Panel className="p-5">
      <h2 className="font-semibold">Connect LeetCode to get your first plan</h2>
      <p className="mt-1 mb-4 text-sm text-muted">
        Add your username, weekly hours and contest date. lit builds the week around them.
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

function Streak({ days }: { days: number }) {
  return (
    <section>
      <SectionTitle>Streak</SectionTitle>
      <p className="text-sm text-muted">
        <span className="mr-1.5 text-3xl font-semibold tracking-tight text-ink">{days}</span>
        {days === 1 ? 'day' : 'days'} in a row
      </p>
    </section>
  )
}

function NextPicks() {
  const next = useNext(true)
  return (
    <section>
      <SectionTitle>What should I do next?</SectionTitle>
      {next.isError && <ErrorNote error={next.error} retry={() => next.refetch()} />}
      {next.isPending && <p className="text-sm text-muted">Loading…</p>}
      {next.data?.length === 0 && <p className="text-sm text-muted">No picks yet. Sync to load the problem list.</p>}
      <ul className="space-y-3">
        {next.data?.map((p) => (
          <li key={p.slug}>
            <a href={p.url} target="_blank" rel="noreferrer" className="group block">
              <span className="font-medium group-hover:underline">{p.title}</span>
              <span className="block text-sm text-muted">
                {p.difficulty}. {p.reason}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function SyncStatus({ last }: { last: SyncRun | null }) {
  const sync = useSync()
  return (
    <section>
      <SectionTitle>LeetCode</SectionTitle>
      <p className="mb-2 text-sm text-muted">
        {last?.status === 'running'
          ? `Sync started ${timeAgo(last.started_at)} and hasn’t finished`
          : last?.status === 'error'
            ? `Last tried ${timeAgo(last.started_at)}`
            : last ? `Synced ${timeAgo(last.finished_at ?? last.started_at)}` : 'Not synced yet'}
      </p>
      <Button onClick={() => sync.mutate()} disabled={sync.isPending}>
        <RefreshCw aria-hidden className={`size-4 ${sync.isPending ? 'animate-spin' : ''}`} />
        {sync.isPending ? 'Syncing…' : 'Sync now'}
      </Button>
      {sync.isError && <p role="alert" className="mt-2 text-sm text-danger">{sync.error.message}</p>}
    </section>
  )
}
