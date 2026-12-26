import { ExternalLink, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useWidth } from '../components/charts'
import { Button, IconButton, inputClass, PageHeader, SectionTitle, selectClass } from '../components/ui'
import { useAddTest, useRemoveTest, type Sat } from './api'
import { short, total } from './lib'
import { WithSat } from './parts'

export const SatTests = () => <WithSat>{(sat) => <Page sat={sat} />}</WithSat>

// The full-length tests College Board has out for the digital SAT.
const NAMES = ['December SAT', ...[4, 5, 6, 7, 8, 9, 10, 11].map((n) => `Practice test ${n}`)]

function Page({ sat }: { sat: Sat }) {
  const remove = useRemoveTest()
  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Tests" sub={`Goal: ${total(sat.goal)} or more, with ${sat.goal.math} in math`}>
        <a
          href="https://bluebook.collegeboard.org/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium hover:underline"
        >
          Open Bluebook <ExternalLink aria-hidden className="size-3.5 text-muted" />
        </a>
      </PageHeader>
      <div className="ruled flex-1 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section>
          <SectionTitle>Scores</SectionTitle>
          <div className="border-b border-line px-4 py-3 md:px-5">
            {sat.tests.length ? (
              <ScoreLine points={sat.tests.map(total)} goal={total(sat.goal)} />
            ) : (
              <p className="text-muted">Start with your December score. Every practice test after it shows up here against your goal.</p>
            )}
          </div>
          {sat.tests.length > 0 && (
            <table className="w-full text-sm tabular-nums">
              <thead className="text-left text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pl-4 font-medium md:pl-5">Test</th>
                  <th scope="col" className="px-2 text-right font-medium">Math</th>
                  <th scope="col" className="px-2 text-right font-medium">R&W</th>
                  <th scope="col" className="px-2 text-right font-medium">Total</th>
                  <th scope="col" className="w-12"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line border-b border-line">
                {[...sat.tests].reverse().map((t) => (
                  <tr key={t.id}>
                    <th scope="row" className="py-1 pl-4 text-left font-medium md:pl-5">
                      {t.name} <span className="font-normal text-muted max-sm:block">{short(t.date)}</span>
                    </th>
                    <td className="px-2 text-right">{t.math}</td>
                    <td className="px-2 text-right">{t.rw}</td>
                    <td className="px-2 text-right font-medium">{total(t)}</td>
                    <td>
                      <IconButton label={`Remove ${t.name}`} className="size-10!" onClick={() => remove.mutate(t.id)}>
                        <Trash2 className="size-4" />
                      </IconButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {remove.isError && <p role="alert" className="px-4 py-3 text-sm text-danger md:px-5">{remove.error.message}</p>}
        </section>
        <section>
          <SectionTitle>Add a score</SectionTitle>
          <div className="px-4 py-4 md:px-5">
            <ScoreForm sat={sat} key={sat.tests.length} />
          </div>
        </section>
      </div>
    </div>
  )
}

function ScoreForm({ sat }: { sat: Sat }) {
  const add = useAddTest()
  const taken = new Set(sat.tests.map((t) => t.name))
  const names = [...NAMES.filter((n) => !taken.has(n)), 'March SAT', 'Another test']
  const [name, setName] = useState(names[0]!)
  const [date, setDate] = useState(sat.today)
  const [math, setMath] = useState('')
  const [rw, setRw] = useState('')
  function save(e: FormEvent) {
    e.preventDefault()
    add.mutate({ name, date, math: Number(math), rw: Number(rw) })
  }
  const score = (label: string, value: string, set: (v: string) => void) => (
    <label className="text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        required
        min={200}
        max={800}
        step={10}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={`${inputClass} w-28`}
      />
    </label>
  )
  return (
    <form onSubmit={save} aria-label="Add a score" className="space-y-4">
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Test</span>
          <select value={name} onChange={(e) => setName(e.target.value)} className={selectClass}>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Day</span>
          <input type="date" required max={sat.today} value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClass} w-auto`} />
        </label>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        {score('Math', math, setMath)}
        {score('Reading and writing', rw, setRw)}
      </div>
      <Button type="submit" variant="primary" className="min-h-10 px-4" disabled={add.isPending}>
        {add.isPending ? 'Saving…' : 'Add score'}
      </Button>
      {add.isError && <p role="alert" className="text-sm text-danger">{add.error.message}</p>}
    </form>
  )
}

/** Total scores in order, against the goal. The table below it has the numbers. */
function ScoreLine({ points, goal }: { points: number[]; goal: number }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const H = 190
  const m = { top: 24, right: 22, bottom: 12, left: 22 }
  const low = Math.min(...points, goal) - 40
  const x = (i: number) => m.left + (points.length > 1 ? (i / (points.length - 1)) * (width - m.left - m.right) : 0)
  const y = (v: number) => m.top + ((1600 - v) / (1600 - low)) * (H - m.top - m.bottom)
  const crowded = points.length > 1 && x(1) - x(0) < 38
  const color = 'var(--t-coding)'
  return (
    <div ref={ref}>
      <svg role="img" aria-label={`Total scores: ${points.join(', ')}. Goal ${goal}.`} width={width} height={H} className="block">
        <line x1={0} x2={width} y1={y(goal)} y2={y(goal)} stroke="var(--muted)" strokeDasharray="4 3" />
        <text x={0} y={y(goal) - 6} fontSize="12" fill="var(--muted)">Goal {goal}</text>
        <polyline points={points.map((p, i) => `${x(i)},${y(p)}`).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(p)} r="4.5" fill={color} stroke="var(--surface)" strokeWidth="2" />
            {(!crowded || i === 0 || i === points.length - 1) && (
              <text x={x(i)} y={y(p) + 20} fontSize="12" fontWeight="600" textAnchor="middle" fill="var(--ink)">{p}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  )
}
