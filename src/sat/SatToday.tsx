import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { DuneScene } from '../components/Dunes'
import { Meter } from '../components/charts'
import { SectionTitle } from '../components/ui'
import { formatDate, formatMinutes, weekStart } from '../lib/dates'
import { plural } from '../lib/journey'
import type { Sat, Section } from './api'
import { daysTo, isDue, latest, SECTIONS, short, total } from './lib'
import { SatTaskRow, WithSat } from './parts'

const LATE_SHOWN = 3

export const SatToday = () => <WithSat>{(sat) => <Page sat={sat} />}</WithSat>

function Page({ sat }: { sat: Sat }) {
  const { today, tasks } = sat
  const left = daysTo(today, sat.test_date)
  const now = tasks.filter((t) => t.date === today)
  const late = tasks.filter((t) => t.date < today && !t.done)
  const next = tasks.find((t) => t.date > today)
  const week = tasks.filter((t) => weekStart(t.date) === weekStart(today))
  const share = (list: typeof tasks) => (list.length ? list.filter((t) => t.done).length / list.length : 0)
  return (
    <div className="flex flex-1 flex-col">
      <DuneScene day={share(now)} week={share(week)}>
        <div className="min-h-60 px-4 pt-5 md:min-h-64 md:px-8 md:pt-7">
          <h1 className="text-4xl leading-none md:text-6xl">
            {left > 0 ? `${plural(left, 'day')} to the SAT` : left === 0 ? 'SAT day' : 'The SAT is done'}
          </h1>
          <p className="mt-3">{formatDate(sat.test_date, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        </div>
      </DuneScene>
      <div className="ruled flex-1 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          <SectionTitle aside={now.length ? formatMinutes(now.reduce((n, t) => n + t.minutes, 0)) : undefined}>Today</SectionTitle>
          {now.length ? (
            <ul className="divide-y divide-line border-b border-line">
              {now.map((t) => (
                <SatTaskRow key={t.id} task={t} />
              ))}
            </ul>
          ) : (
            <p className="border-b border-line px-4 py-4 text-muted md:px-5">
              {left < 0 ? 'Nothing left to do. Add your score when it comes out.' : 'Nothing planned today.'}
            </p>
          )}
          {next && (
            <p className="border-b border-line px-4 py-3 text-sm text-muted md:px-5">
              Next, {formatDate(next.date, { weekday: 'long' })}: {next.title}
            </p>
          )}
          {left >= 0 && late.length > 0 && (
            <section>
              <SectionTitle aside={late.length > LATE_SHOWN ? <Link to="/sat/plan" className="hover:underline">All {late.length}</Link> : undefined}>
                Left from earlier
              </SectionTitle>
              <ul className="divide-y divide-line border-b border-line">
                {late.slice(0, LATE_SHOWN).map((t) => (
                  <SatTaskRow key={t.id} task={t} when={short(t.date)} />
                ))}
              </ul>
            </section>
          )}
        </div>
        <Standing sat={sat} />
      </div>
    </div>
  )
}

function Standing({ sat }: { sat: Sat }) {
  const score = latest(sat)
  const due = sat.mistakes.filter((m) => isDue(m, sat.today)).length
  const problems = sat.groups.flatMap((g) => g.problems)
  const right = problems.filter((p) => p.result === 'right').length
  return (
    <section>
      <SectionTitle aside={score?.name}>Where you are</SectionTitle>
      <div className="border-b border-line px-4 py-4 md:px-5">
        {score ? (
          <p className="font-serif text-5xl leading-none tabular-nums">{total(score)}</p>
        ) : (
          <Link to="/sat/tests" className="font-medium underline underline-offset-4">Add your last score</Link>
        )}
        <p className="mt-1 text-sm text-muted">Goal: {total(sat.goal)} or more</p>
        <dl className="mt-4 space-y-3 text-sm">
          {(['math', 'rw'] as Section[]).map((s) => (
            <div key={s}>
              <div className="mb-1 flex justify-between gap-3">
                <dt>{SECTIONS[s].name}</dt>
                <dd className="tabular-nums">
                  {score && <span className="font-medium">{score[s]} </span>}
                  <span className="text-muted">{score ? 'of' : 'Goal'} {sat.goal[s]}</span>
                </dd>
              </div>
              {/* Scores start at 200. */}
              <Meter value={score ? score[s] - 200 : 0} max={sat.goal[s] - 200} color={SECTIONS[s].color} />
            </div>
          ))}
        </dl>
      </div>
      <Row to="/sat/mistakes" label="Mistakes" value={due ? `${due} to redo` : 'None due'} />
      <Row to="/sat/math" label="Bedrock 125" value={`${right} of ${problems.length} right`} />
      <Row to="/sat/tests" label="Tests" value={plural(sat.tests.length, 'score')} />
    </section>
  )
}

function Row({ to, label, value }: { to: string; label: string; value: string }) {
  return (
    <Link to={to} className="flex min-h-12 items-center gap-2 border-b border-line px-4 text-sm font-medium hover:bg-sunken md:px-5">
      {label} <span className="font-normal text-muted">{value}</span>
      <ArrowRight aria-hidden className="ml-auto size-4" />
    </Link>
  )
}
