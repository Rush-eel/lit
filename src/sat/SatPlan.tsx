import { ExternalLink } from 'lucide-react'
import { PageHeader, SectionTitle } from '../components/ui'
import { formatDate, formatMinutes, weekStart } from '../lib/dates'
import type { Sat } from './api'
import { SECTIONS, short } from './lib'
import { SatTaskRow, WithSat } from './parts'

export const SatPlan = () => <WithSat>{(sat) => <Page sat={sat} />}</WithSat>

/** Every week up to the test. Weeks that are over start folded. */
function Page({ sat }: { sat: Sat }) {
  const now = weekStart(sat.today)
  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Plan" sub={`Up to the test on ${formatDate(sat.test_date, { month: 'long', day: 'numeric' })}`} />
      <div className="ruled flex-1 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          {sat.weeks.map((w) => {
            const tasks = sat.tasks.filter((t) => weekStart(t.date) === w.start)
            const done = tasks.filter((t) => t.done).length
            return (
              <details key={w.start} open={w.start === now} className="border-b border-line">
                <summary className={`px-4 py-3 md:px-5 ${w.start === now ? 'bg-now' : 'hover:bg-sunken'}`}>
                  <span className="font-medium">{w.focus}</span>
                  <span className="block pl-4 text-sm text-muted">
                    {w.start === now ? 'This week' : `Week of ${short(w.start)}`}, {formatMinutes(tasks.reduce((n, t) => n + t.minutes, 0))}, {done} of {tasks.length} done
                  </span>
                </summary>
                <ul className="divide-y divide-line border-t border-line">
                  {tasks.map((t) => (
                    <SatTaskRow key={t.id} task={t} when={formatDate(t.date, { weekday: 'short', month: 'short', day: 'numeric' })} />
                  ))}
                </ul>
              </details>
            )
          })}
        </div>
        <section>
          <SectionTitle>When a topic won’t stick</SectionTitle>
          <ul className="divide-y divide-line border-b border-line">
            {sat.resources.map((r) => (
              <li key={r.url}>
                <a href={r.url} target="_blank" rel="noreferrer" className="block px-4 py-2.5 hover:bg-sunken md:px-5">
                  <span className="font-medium">
                    {r.title}
                    <ExternalLink aria-hidden className="ml-1 inline size-3 align-baseline text-muted" />
                  </span>
                  <span className="block text-sm text-muted">
                    {r.by}. {SECTIONS[r.section].name}
                    {r.minutes !== null && `, ${formatMinutes(r.minutes)}`}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
