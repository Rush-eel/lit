import { Search } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useFindProblems, useJournal } from '../api/hooks'
import type { Journal as JournalData, JournalProblem, ProblemRef } from '../api/types'
import { OutcomeLabel } from '../components/Outcome'
import { ErrorNote, inputClass, Loading, PageHeader, SectionTitle, selectClass, Tabs } from '../components/ui'
import { formatDate } from '../lib/dates'
import { dueText, isDue, totalTries } from '../lib/journal'
import { plural } from '../lib/journey'

type Show = 'all' | 'due' | 'hard'

/** Every problem written about, soonest review first. */
export function Journal() {
  const journal = useJournal()
  const [params, setParams] = useSearchParams()
  const [topic, setTopic] = useState('')
  if (journal.isError)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote error={journal.error} retry={() => journal.refetch()} />
      </div>
    )
  if (!journal.data) return <Loading />
  const { problems, today, unwritten } = journal.data
  const lists: Record<Show, JournalProblem[]> = {
    all: problems,
    due: problems.filter((p) => isDue(p, today)),
    hard: problems.filter((p) => p.attempts[0]?.outcome !== 'solved'),
  }
  const at = params.get('show')
  const show: Show = at === 'due' || at === 'hard' ? at : 'all'
  const topics = [...new Set(problems.map((p) => p.topic).filter((t) => t !== null))].sort()
  // A topic can lose its last problem, so a stale pick means every topic.
  const picked = topics.includes(topic) ? topic : ''
  const shown = lists[show].filter((p) => !picked || p.topic === picked)
  const count = (n: number) => <span className="ml-1.5 text-muted tabular-nums">{n}</span>

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Journal" sub={problems.length ? `${plural(problems.length, 'problem')} written about` : undefined} />
      <Finder />
      <div className="ruled flex-1 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          <Tabs
            name="journal"
            label="Show"
            value={show}
            onChange={(id) => setParams(id === 'all' ? {} : { show: id }, { replace: true })}
            items={[
              { id: 'all', label: <>All{count(lists.all.length)}</> },
              { id: 'due', label: <>Due for review{count(lists.due.length)}</> },
              { id: 'hard', label: <>Still tricky{count(lists.hard.length)}</> },
            ]}
          />
          <div role="tabpanel" id="journal-panel" aria-labelledby={`journal-tab-${show}`}>
            {topics.length > 1 && (
              <div className="border-b border-line px-4 py-2 md:px-5">
                <select aria-label="Topic" value={picked} onChange={(e) => setTopic(e.target.value)} className={`${selectClass} max-w-full`}>
                  <option value="">Every topic</option>
                  {topics.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            )}
            {shown.length ? (
              <ul className="divide-y divide-line border-b border-line">
                {shown.map((p) => (
                  <Row key={p.slug} problem={p} today={today} />
                ))}
              </ul>
            ) : (
              <p className="px-4 py-5 text-muted md:px-5">{nothing(show, problems.length)}</p>
            )}
          </div>
        </div>
        <Unwritten problems={unwritten} />
      </div>
    </div>
  )
}

const nothing = (show: Show, total: number) =>
  !total
    ? 'Nothing here yet. Write down how a problem went and it comes back for review before you forget it.'
    : show === 'due'
      ? 'Nothing is due. Reviews show up here and in your plan on the day.'
      : show === 'hard'
        ? 'Nothing tricky right now. Problems where you got stuck or needed a hint wait here.'
        : 'Nothing in this topic yet.'

function Row({ problem: p, today }: { problem: JournalProblem; today: string }) {
  const last = p.attempts[0]
  return (
    <li>
      <Link to={`/journal/${p.slug}`} className="flex items-start justify-between gap-4 px-4 py-3 hover:bg-sunken md:px-5">
        <span className="min-w-0">
          <span className="block font-medium">{p.title}</span>
          <span className="block text-sm text-muted">{[p.difficulty, p.topic].filter(Boolean).join(', ')}</span>
        </span>
        <span className="shrink-0 text-right text-sm">
          {last && <OutcomeLabel outcome={last.outcome} />}
          <span className="block text-muted">
            {plural(totalTries(p), 'attempt')},{' '}
            <span className={isDue(p, today) ? 'font-medium text-ink' : ''}>{dueText(p.next_review, today).replace('Review', 'review')}</span>
          </span>
        </span>
      </Link>
    </li>
  )
}

/** Finds any LeetCode problem, written about or not. */
function Finder() {
  const [text, setText] = useState('')
  const q = useDeferredValue(text.trim())
  const found = useFindProblems(q)
  return (
    <div className="border-b border-line bg-surface px-4 py-3 md:px-6">
      <label className="relative block max-w-xl">
        <span className="sr-only">Find a problem to write about</span>
        <Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-4 text-muted" />
        <input
          type="search"
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          placeholder="Find a problem by name, number or link"
          className={`${inputClass} pl-9`}
        />
      </label>
      {q && (
        <div className="mt-2 max-w-xl">
          {found.isError && <ErrorNote error={found.error} retry={() => found.refetch()} />}
          {found.data?.length === 0 && <p className="text-sm text-muted">No problem matches that.</p>}
          <ul>
            {found.data?.map((p) => (
              <li key={p.slug}>
                <ProblemLink problem={p} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function ProblemLink({ problem: p, aside }: { problem: ProblemRef; aside?: string }) {
  return (
    <Link to={`/journal/${p.slug}`} className="flex min-h-11 items-center justify-between gap-3 rounded-md px-2 text-sm hover:bg-sunken">
      <span className="min-w-0 font-medium">{p.title}</span>
      <span className="shrink-0 text-muted">{aside ?? p.difficulty}</span>
    </Link>
  )
}

function Unwritten({ problems }: { problems: JournalData['unwritten'] }) {
  return (
    <section>
      <SectionTitle>Solved, not written up</SectionTitle>
      {problems.length ? (
        <ul className="px-2 py-2 md:px-3">
          {problems.map((p) => (
            <li key={p.slug}>
              <ProblemLink problem={p} aside={formatDate(p.solved, { month: 'short', day: 'numeric' })} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-4 text-sm text-muted md:px-5">You’re all caught up. Solved problems without an entry wait here.</p>
      )}
    </section>
  )
}
