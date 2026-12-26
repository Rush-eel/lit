import { ArrowRight, GraduationCap, Lock, NotebookPen, Settings as Gear } from 'lucide-react'
import { Link } from 'react-router'
import { useJournal, usePlan, useProgress, useRecap, useSettings, useToday } from '../api/hooks'
import type { Task, Today } from '../api/types'
import { DuneScene } from '../components/Dunes'
import { WeeklyMinutes, YearHeatmap } from '../components/ProgressCharts'
import { SyncStatus } from '../components/SyncStatus'
import { ErrorNote, linkButton, Loading, SectionTitle, Stats, TrackDot } from '../components/ui'
import { formatDate, formatMinutes, weekStart } from '../lib/dates'
import { isDue } from '../lib/journal'
import { plural, recapWeek } from '../lib/journey'
import { readBest } from '../lib/sprint'
import { byOrder, challengeNeeds, challengeOpen, totals } from '../lib/tasks'
import { trackColor, trackName } from '../lib/tracks'
import { useSat } from '../sat/api'
import { daysTo } from '../sat/lib'

/** Where the app opens: how it's going, what's next, and what finishing today unlocks. */
export function Home() {
  const settings = useSettings()
  const connected = !!settings.data?.leetcode_username
  const today = useToday(connected)
  const plan = usePlan(connected && today.data ? weekStart(today.data.date) : undefined)
  const progress = useProgress()
  const failed = [settings, today, progress].filter((q) => q.isError)
  if (failed[0])
    return (
      <div className="p-4 md:p-6">
        <ErrorNote error={failed[0].error} retry={() => failed.forEach((q) => q.refetch())} />
      </div>
    )
  if (!settings.data || !today.data || !progress.data) return <Loading />
  const d = today.data
  const p = progress.data
  const tasks = [...d.tasks].sort(byOrder)
  const todo = tasks.filter((t) => t.status === 'todo')
  const day = totals(tasks)
  const week = totals(plan.data?.tasks ?? [])
  const monday = weekStart(d.date)
  const submissions = p.activity.reduce((n, a) => (a.date >= monday ? n + a.submissions : n), 0)

  return (
    <div className="flex flex-1 flex-col">
      <DuneScene day={share(day)} week={share(week)}>
        <div className="flex min-h-64 items-start justify-between gap-3 px-4 pt-5 md:min-h-72 md:px-8 md:pt-7">
          <div>
            <h1 className="text-4xl leading-none md:text-6xl">{headline(d)}</h1>
            <p className="mt-3">
              {formatDate(d.date, { weekday: 'long', month: 'long', day: 'numeric' })}
              {d.days_until_contest !== null && d.days_until_contest >= 0 && (
                <span className="md:hidden">
                  {d.days_until_contest === 0 ? '. The contest is today' : `. ${plural(d.days_until_contest, 'day')} to the contest`}
                </span>
              )}
            </p>
          </div>
          <Link to="/settings" aria-label="Settings" className="-mt-1 -mr-2 grid size-10 place-items-center rounded-md md:hidden">
            <Gear aria-hidden className="size-5" />
          </Link>
        </div>
        <Link
          to="/progress?tab=journey"
          className="absolute right-2 bottom-1 inline-flex min-h-10 items-center px-2 text-sm text-on-dune hover:underline md:right-6"
        >
          Your journey
        </Link>
      </DuneScene>
      <div className="ruled border-b border-line md:grid-cols-2">
        <UpNext tasks={tasks} todo={todo} connected={connected} />
        <Challenge tasks={tasks} connected={connected} />
      </div>
      <RecapRow today={d.date} />
      <JournalRow />
      <SatRow />
      <Stats
        label="At a glance"
        items={[
          { label: 'Day streak', value: d.streak },
          {
            label: 'Studied this week',
            value: formatMinutes(week.done),
            note: week.planned > 0 ? `of ${formatMinutes(week.planned)}` : undefined,
          },
          { label: 'Submissions this week', value: submissions.toLocaleString('en-US') },
          { label: 'Problems solved', value: p.solved.All.toLocaleString('en-US') },
        ]}
      />
      <div className="ruled flex-1 grid-rows-[auto_1fr]">
        <section>
          <SectionTitle>Submissions, past year</SectionTitle>
          <div className="px-4 py-3 md:px-5">
            <YearHeatmap activity={p.activity} today={d.date} />
          </div>
        </section>
        <section>
          <SectionTitle>Weekly minutes</SectionTitle>
          <div className="px-4 py-3 md:px-5">
            <WeeklyMinutes weeks={p.weekly_minutes} today={d.date} />
          </div>
        </section>
      </div>
      {connected && (
        <div className="border-t border-line bg-surface px-4 py-1.5 md:hidden">
          <SyncStatus last={d.last_sync} />
        </div>
      )}
    </div>
  )
}

const share = ({ planned, done }: { planned: number; done: number }) => (planned ? done / planned : 0)

const headline = (d: Today) => (d.streak > 1 ? `${d.streak} days in a row` : 'Welcome back')

function UpNext({ tasks, todo, connected }: { tasks: Task[]; todo: Task[]; connected: boolean }) {
  const now = todo[0]
  const [title, note, to, action] = now
    ? [now.title, undefined, '/today', 'Go to today']
    : !connected && !tasks.length
      ? ['Connect LeetCode to get your first plan', 'Add your username, weekly hours and contest date.', '/settings', 'Open settings']
      : tasks.some((t) => t.status === 'done')
        ? ['That’s today done', 'Rest up, or get a little ahead.', '/today', 'See today']
        : ['A free day', 'Take it off, or get a little ahead.', '/today', 'See today']
  return (
    <section aria-labelledby="home-next" className="flex flex-col items-start px-4 py-5 md:px-8 md:py-6">
      {now && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <TrackDot color={trackColor(now.track)} />
          {trackName(now.track)}, {formatMinutes(now.est_minutes)}
          {todo.length > 1 && `, then ${todo.length - 1} more`}
        </p>
      )}
      <h2 id="home-next" className="mt-1 text-2xl leading-tight">{title}</h2>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
      <div className="mt-auto pt-4">
        <Link to={to} className={linkButton}>
          {action} <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </section>
  )
}

/** The daily game: closed until today's list is finished. */
function Challenge({ tasks, connected }: { tasks: Task[]; connected: boolean }) {
  const open = challengeOpen(tasks, connected)
  const best = readBest()
  return (
    <section aria-labelledby="home-challenge" className={`flex flex-col items-start px-4 py-5 md:px-8 md:py-6 ${open ? 'bg-now!' : ''}`}>
      <p className="text-sm text-muted">Today’s challenge{best > 0 && `, your best is ${best}`}</p>
      <h2 id="home-challenge" className="mt-1 text-2xl leading-tight">Mental math sprint</h2>
      <p className="mt-1 text-sm text-muted">One minute. Every right answer walks you closer to the oasis.</p>
      <div className="mt-auto pt-4">
        {open ? (
          <Link to="/play" className={linkButton}>
            Play <ArrowRight aria-hidden className="size-4" />
          </Link>
        ) : (
          <p className="flex min-h-10 items-center gap-2 text-sm font-medium">
            <Lock aria-hidden className="size-4 text-muted" />
            {challengeNeeds(tasks)}
          </p>
        )}
      </div>
    </section>
  )
}

/** The way into the journal, and how many problems are due. */
function JournalRow() {
  const journal = useJournal().data
  const due = journal?.problems.filter((p) => isDue(p, journal.today)).length ?? 0
  return (
    <Link
      to={due ? '/journal?show=due' : '/journal'}
      className="flex min-h-12 items-center gap-2 border-b border-line bg-surface px-4 text-sm font-medium hover:bg-sunken md:px-8"
    >
      <NotebookPen aria-hidden className="size-4 text-muted" />
      Journal
      {due > 0 && <span className="font-normal">{plural(due, 'problem')} due for review</span>}
      <ArrowRight aria-hidden className="ml-auto size-4" />
    </Link>
  )
}

/** The way into the SAT section, until a month after the test so the score can be added. */
function SatRow() {
  const sat = useSat().data
  const days = sat ? daysTo(sat.today, sat.test_date) : 0
  if (days < -30) return null
  return (
    <Link
      to={days < 0 ? '/sat/tests' : '/sat'}
      className="flex min-h-12 items-center gap-2 border-b border-line bg-surface px-4 text-sm font-medium hover:bg-sunken md:px-8"
    >
      <GraduationCap aria-hidden className="size-4 text-muted" />
      SAT
      {sat && <span className="font-normal">{days < 0 ? 'Add your score when it’s out' : days ? `${plural(days, 'day')} to go` : 'Today'}</span>}
      <ArrowRight aria-hidden className="ml-auto size-4" />
    </Link>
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
