import { ArrowRight, ExternalLink } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { useRecap, useSettings } from '../api/hooks'
import type { Recap as RecapData } from '../api/types'
import { DuneScene, Palm, TopicDune } from '../components/Dunes'
import { PlanWeekButton } from '../components/PlanWeekButton'
import { ErrorNote, Loading, SectionTitle, TrackDot } from '../components/ui'
import { formatDate, formatMinutes } from '../lib/dates'
import { plural, weekShare } from '../lib/journey'
import { trackColor } from '../lib/tracks'
import { isDate, weekRange } from '../lib/week'

/** One week looked back on: what got done, what grew, what comes next. */
export function Recap() {
  const { monday } = useParams()
  const valid = !!monday && isDate(monday)
  const recap = useRecap(valid ? monday : undefined)
  if (!valid) return <Navigate to="/progress?tab=journey" replace />
  if (recap.isError)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote error={recap.error} retry={() => recap.refetch()} />
      </div>
    )
  if (!recap.data) return <Loading />
  const r = recap.data
  const quiet = r.tasks_done === 0 && r.problems.length === 0
  const share = weekShare(r)

  return (
    <div className="flex flex-1 flex-col">
      <div className="grid min-h-60 flex-1 md:min-h-72">
        <DuneScene day={share} week={share}>
          <div className="px-4 pt-5 md:px-8 md:pt-7">
            <p>
              {r.over ? 'Your week' : 'Your week so far'}, {weekRange(r.week_start, r.week_start.slice(0, 4))}
            </p>
            <h1 className="mt-1 max-w-2xl text-4xl leading-tight md:text-5xl">{headline(r, quiet)}</h1>
          </div>
        </DuneScene>
      </div>
      <dl className="ruled grid-cols-3 border-b border-line">
        <Fact label="Studied" value={formatMinutes(r.done)} note={r.planned ? `of ${formatMinutes(r.planned)} planned` : ''} />
        <Fact label="Tasks done" value={String(r.tasks_done)} note={r.tasks_planned ? `of ${r.tasks_planned}` : ''} />
        <Fact label="Days you showed up" value={String(r.active_days)} note="of 7" />
      </dl>
      <div className="ruled lg:grid-cols-3">
        <section>
          <SectionTitle>What you solved</SectionTitle>
          <Solved problems={r.problems} />
        </section>
        <section>
          <SectionTitle>What grew most</SectionTitle>
          <div className="px-4 py-4 md:px-5">
            {r.grew ? (
              <Link to={`/roadmap?track=coding&topic=${r.grew.id}`} className="group block">
                <TopicDune value={r.grew.solved / r.grew.target} />
                <h3 className="mt-2 font-medium group-hover:underline">{r.grew.name}</h3>
                <p className="text-sm text-muted">
                  {plural(r.grew.gain, 'more problem')}, now {r.grew.solved} of {r.grew.target}
                </p>
              </Link>
            ) : (
              <p className="text-sm text-muted">No dune grew this week. One new problem is enough to move one.</p>
            )}
            {r.finished.length > 0 && (
              <ul className="mt-4 space-y-2 border-t border-line pt-3">
                {r.finished.map((t) => (
                  <li key={t.id} className="flex items-center gap-2.5">
                    <Palm className="h-8 w-auto shrink-0" />
                    <span>
                      <span className="font-medium">{t.name}</span> <span className="text-sm text-muted">finished</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
        <section>
          <SectionTitle>What’s next</SectionTitle>
          <Next next={r.next} />
        </section>
      </div>
      <div className="border-t border-line bg-surface px-4 py-2 md:px-8">
        <Link to="/progress?tab=journey" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium hover:underline">
          See the whole journey <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </div>
  )
}

function headline(r: RecapData, quiet: boolean) {
  if (quiet) return r.over ? 'A quiet week. The road is still there.' : 'Nothing yet, and there’s still time.'
  const first = r.finished[0]
  if (first) return r.finished.length > 1 ? `You finished ${plural(r.finished.length, 'topic')}` : `You finished ${first.name}`
  if (r.planned && r.done >= r.planned) return 'You reached the oasis'
  if (r.problems.length) return `${plural(r.problems.length, 'new problem')} solved`
  return `${plural(r.tasks_done, 'task')} done`
}

function Fact({ label, value, note }: { label: string; value: string; note: ReactNode }) {
  return (
    <div className="px-4 py-3 md:px-8">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-serif text-2xl leading-tight md:text-3xl">
        {value} <span className="block font-sans text-sm text-muted sm:inline">{note}</span>
      </dd>
    </div>
  )
}

const SHOWN = 6

function Solved({ problems }: { problems: RecapData['problems'] }) {
  if (problems.length === 0) return <p className="px-4 py-4 text-sm text-muted md:px-5">No new problems this week.</p>
  return (
    <ul className="divide-y divide-line">
      {problems.slice(0, SHOWN).map((p) => (
        <li key={p.slug} className="flex items-baseline justify-between gap-3 px-4 py-2 md:px-5">
          <a href={p.url} target="_blank" rel="noreferrer" className="min-w-0 hover:underline">
            {p.title} <ExternalLink aria-hidden className="inline size-3 text-muted" />
          </a>
          <span className="shrink-0 text-sm text-muted">{p.difficulty}</span>
        </li>
      ))}
      {problems.length > SHOWN && (
        <li className="px-4 py-2 text-sm text-muted md:px-5">and {problems.length - SHOWN} more</li>
      )}
    </ul>
  )
}

function Next({ next }: { next: RecapData['next'] }) {
  const connected = !!useSettings().data?.leetcode_username
  const when = `Week of ${formatDate(next.week_start, { month: 'long', day: 'numeric' })}`
  return (
    <div className="px-4 py-4 md:px-5">
      <p className="text-sm text-muted">
        {when}
        {next.ready && `, ${formatMinutes(next.minutes)} planned`}
        {!next.ready && next.past && ', no plan'}
      </p>
      {next.ready ? (
        <>
          <ul className="mt-2 space-y-1.5">
            {next.focus.map((t) => (
              <li key={t.id} className="flex items-baseline gap-2">
                <TrackDot color={trackColor(t.track)} className="size-2" />
                <span className="font-medium">{t.name}</span>
              </li>
            ))}
          </ul>
          <Link to={`/week/${next.week_start}`} className="mt-3 inline-flex min-h-10 items-center text-sm underline underline-offset-2">
            Open that week
          </Link>
        </>
      ) : connected && !next.past ? (
        <PlanWeekButton mondays={[next.week_start]} label="Plan it now" className="mt-3" />
      ) : null}
    </div>
  )
}
