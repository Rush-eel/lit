import { Check, ExternalLink, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Meter } from '../components/charts'
import { PageHeader, SectionTitle, selectClass, Tabs } from '../components/ui'
import { useMarkProblem, type Result, type Sat, type SatGroup, type SatProblem } from './api'
import { SECTIONS } from './lib'
import { WithSat } from './parts'

export const SatMath = () => <WithSat>{(sat) => <Page sat={sat} />}</WithSat>

const right = (g: SatGroup) => g.problems.filter((p) => p.result === 'right').length

/** The Bedrock 125: one problem for every type on the test. An 800 means none of them is a surprise. */
function Page({ sat }: { sat: Sat }) {
  const [params, setParams] = useSearchParams()
  const { groups } = sat
  const missed = groups.map((g) => ({ ...g, problems: g.problems.filter((p) => p.result === 'missed') })).filter((g) => g.problems.length)
  const count = missed.reduce((n, g) => n + g.problems.length, 0)
  const show = params.get('show') === 'missed' ? 'missed' : 'types'
  const group =
    groups.find((g) => g.id === params.get('group')) ?? groups.find((g) => g.problems.some((p) => !p.result)) ?? groups[0]!
  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Math" sub={`${groups.reduce((n, g) => n + right(g), 0)} of 125 problem types right`} />
      <Tabs
        name="sat-math"
        label="Show"
        value={show}
        onChange={(id) => setParams(id === 'missed' ? { show: id } : {}, { replace: true })}
        items={[
          { id: 'types', label: 'Every type' },
          { id: 'missed', label: <>Missed <span className="ml-1 text-muted tabular-nums">{count}</span></> },
        ]}
      />
      <div role="tabpanel" id="sat-math-panel" aria-labelledby={`sat-math-tab-${show}`} className="flex flex-1 flex-col">
        {show === 'missed' ? (
          <div className="flex-1 bg-surface">
            {missed.map((g) => (
              <Problems key={g.id} group={g} />
            ))}
            {!count && <p className="px-4 py-5 text-muted md:px-5">Nothing missed right now. Types you miss wait here until you get them right.</p>}
          </div>
        ) : (
          <div className="ruled flex-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
            <div className="max-md:hidden">
              <ul className="divide-y divide-line border-b border-line">
                {groups.map((g) => (
                  <li key={g.id}>
                    <Link
                      to={`/sat/math?group=${g.id}`}
                      replace
                      aria-current={g.id === group.id ? 'true' : undefined}
                      className={`block px-5 py-2.5 text-sm ${g.id === group.id ? 'bg-now font-medium' : 'hover:bg-sunken'}`}
                    >
                      <span className="mb-1.5 flex justify-between gap-3">
                        {g.name}
                        <span className="shrink-0 font-normal text-muted tabular-nums">{right(g)}/{g.problems.length}</span>
                      </span>
                      <Meter value={right(g)} max={g.problems.length} color={SECTIONS.math.color} />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="border-b border-line px-4 py-2 md:hidden">
                <select
                  aria-label="Topic"
                  value={group.id}
                  onChange={(e) => setParams({ group: e.target.value }, { replace: true })}
                  className={`${selectClass} w-full`}
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({right(g)}/{g.problems.length})
                    </option>
                  ))}
                </select>
              </div>
              <Problems group={group} />
              <p className="px-4 py-3 text-sm text-muted md:px-5">
                The problems open on Bedrock, which needs a free account. Mark each one here: right only if you got it without help.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Problems({ group }: { group: SatGroup }) {
  return (
    <section>
      <SectionTitle>{group.name}</SectionTitle>
      <ul className="divide-y divide-line border-b border-line">
        {group.problems.map((p) => (
          <Problem key={p.id} problem={p} />
        ))}
      </ul>
    </section>
  )
}

const MARKS: { id: Result; label: string; icon: typeof Check; on: string }[] = [
  { id: 'right', label: 'Got it right', icon: Check, on: 'border-good text-good' },
  { id: 'missed', label: 'Missed it', icon: X, on: 'border-danger text-danger' },
]

function Problem({ problem: p }: { problem: SatProblem }) {
  const mark = useMarkProblem()
  return (
    <li className="flex items-center gap-2 py-1.5 pr-3 pl-4 md:pl-5">
      <a href={p.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 py-1 hover:underline">
        <span className="font-medium">
          {p.name}
          <ExternalLink aria-hidden className="ml-1 inline size-3 align-baseline text-muted" />
        </span>
        <span className="block text-sm text-muted">{p.level}</span>
      </a>
      {MARKS.map(({ id, label, icon: Icon, on }) => {
        const pressed = p.result === id
        return (
          <button
            key={id}
            type="button"
            aria-pressed={pressed}
            aria-label={`${label}: ${p.name}`}
            title={label}
            onClick={() => mark.mutate({ id: p.id, result: pressed ? null : id })}
            className={`grid size-10 shrink-0 place-items-center rounded-md border ${pressed ? `${on} bg-sunken` : 'border-transparent text-muted hover:bg-sunken hover:text-ink'}`}
          >
            <Icon aria-hidden className="size-4" strokeWidth={pressed ? 3 : 2} />
          </button>
        )
      })}
    </li>
  )
}
