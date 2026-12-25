import { ArrowLeft, ExternalLink, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useEditEntry, useEraseEntry, useFindProblems, useJournal, useWriteEntry } from '../api/hooks'
import type { Entry, ProblemRef } from '../api/types'
import { EntryForm } from '../components/EntryForm'
import { OutcomeLabel } from '../components/Outcome'
import { Button, ErrorNote, IconButton, Loading, SectionTitle } from '../components/ui'
import { formatDate, formatMinutes } from '../lib/dates'
import { bodyOf, dueText, emptyEntry, isDue, totalTries } from '../lib/journal'
import { plural } from '../lib/journey'

/** One problem: what past sittings taught you, and a place to write the next one down. */
export function JournalProblem() {
  const { slug = '' } = useParams()
  const journal = useJournal()
  const written = journal.data?.problems.find((p) => p.slug === slug)
  const found = useFindProblems(journal.data && !written ? slug : '')
  const problem = written ?? found.data?.find((p) => p.slug === slug)
  const failed = journal.isError ? journal : found.isError ? found : undefined
  if (failed)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote error={failed.error} retry={() => failed.refetch()} />
      </div>
    )
  if (!journal.data || (!problem && found.isPending)) return <Loading />
  if (!problem)
    return (
      <div className="px-4 py-8 md:px-6">
        <h1 className="text-3xl">That problem isn’t in the list</h1>
        <Link to="/journal" className="mt-3 inline-flex min-h-10 items-center underline underline-offset-2">
          Back to the journal
        </Link>
      </div>
    )
  return <Pages key={slug} problem={problem} today={journal.data.today} review={written?.next_review} attempts={written?.attempts ?? []} />
}

function Pages({ problem: p, today, review, attempts }: { problem: ProblemRef; today: string; review?: string; attempts: Entry[] }) {
  const [params, setParams] = useSearchParams()
  const editing = attempts.find((a) => String(a.id) === params.get('entry'))
  const edit = (id?: number) => setParams(id ? { entry: String(id) } : {}, { replace: true })
  const [writing, setWriting] = useState(false)
  // A due review works best from memory, so the notes wait until asked for.
  const due = review !== undefined && isDue({ next_review: review }, today)
  const [peek, setPeek] = useState(false)
  const hidden = due && !peek && !editing
  const write = useWriteEntry()
  const change = useEditEntry()
  const open = writing || attempts.length === 0

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface px-4 pt-2 pb-4 md:px-6">
        <Link to="/journal" className="inline-flex min-h-10 items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ArrowLeft aria-hidden className="size-4" /> Journal
        </Link>
        <h1 className="text-3xl leading-tight md:text-4xl">{p.title}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted">
          <span>{[p.difficulty, p.topic].filter(Boolean).join(', ')}</span>
          {attempts.length > 0 && (
            <span>
              {plural(totalTries({ attempts }), 'attempt')} over {plural(new Set(attempts.map((a) => a.date)).size, 'day')}
            </span>
          )}
          {review && <span className={due ? 'font-medium text-ink' : ''}>{dueText(review, today)}</span>}
          <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1 underline underline-offset-2 hover:text-ink">
            Open on LeetCode <ExternalLink aria-hidden className="size-3.5" />
          </a>
        </p>
      </header>
      <div className="ruled flex-1 lg:grid-cols-2">
        <section>
          <SectionTitle>{attempts.length ? 'Your entries' : 'No entries yet'}</SectionTitle>
          {hidden ? (
            <div className="px-4 py-5 md:px-5">
              <p>This one is due for review. Try to solve it from memory, then look.</p>
              <Button className="mt-3 min-h-10" onClick={() => setPeek(true)}>
                Show my notes
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {attempts.map((a) => (
                <li key={a.id} className="px-4 py-4 md:px-5">
                  {editing?.id === a.id ? (
                    <EntryForm
                      start={bodyOf(a)}
                      today={today}
                      saving={change.isPending}
                      error={change.error?.message}
                      onSave={(body) => change.mutate({ id: a.id, ...body }, { onSuccess: () => edit() })}
                      onCancel={() => edit()}
                    />
                  ) : (
                    <EntryView entry={a} onEdit={() => edit(a.id)} />
                  )}
                </li>
              ))}
              {!attempts.length && (
                <li className="px-4 py-4 text-muted md:px-5">
                  Write down how it went. Your answer decides when it comes back: in 2 days if you got stuck, 5 if you
                  needed a hint, and a week or more if you solved it.
                </li>
              )}
            </ul>
          )}
        </section>
        <section>
          <SectionTitle>New entry</SectionTitle>
          <div className="px-4 py-4 md:px-5">
            {open ? (
              <EntryForm
                start={emptyEntry(today)}
                today={today}
                saving={write.isPending}
                error={write.error?.message}
                onSave={(body) => write.mutate({ slug: p.slug, ...body }, { onSuccess: () => { setWriting(false); setPeek(true) } })}
                onCancel={attempts.length ? () => setWriting(false) : undefined}
              />
            ) : (
              <>
                {write.isSuccess && review && (
                  <p role="status" className="mb-3">
                    Saved. {dueText(review, today)}.
                  </p>
                )}
                <Button className="min-h-10" onClick={() => setWriting(true)}>
                  I tried it again
                </Button>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

function EntryView({ entry: a, onEdit }: { entry: Entry; onEdit: () => void }) {
  const erase = useEraseEntry()
  const [sure, setSure] = useState(false)
  const day = formatDate(a.date, { month: 'long', day: 'numeric', year: 'numeric' })
  const notes = [
    ['The key idea', a.idea],
    ['Where you struggled', a.struggle],
    ['Next time', a.improve],
  ].filter(([, text]) => text)
  return (
    <article aria-label={`Entry from ${day}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-medium">{day}</h3>
          <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
            <OutcomeLabel outcome={a.outcome} />
            <span>
              {plural(a.tries, 'attempt')}
              {a.minutes !== null && `, ${formatMinutes(a.minutes)}`}
            </span>
          </p>
        </div>
        <span className="flex">
          <IconButton label={`Edit entry from ${day}`} className="max-sm:size-10" onClick={onEdit}>
            <Pencil className="size-4" />
          </IconButton>
          <IconButton label={`Delete entry from ${day}`} className="max-sm:size-10" onClick={() => setSure(true)}>
            <Trash2 className="size-4" />
          </IconButton>
        </span>
      </div>
      {sure && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          Delete this entry for good?
          <Button variant="danger" className="min-h-10" disabled={erase.isPending} onClick={() => erase.mutate(a.id)}>
            Delete
          </Button>
          <Button variant="ghost" className="min-h-10" onClick={() => setSure(false)}>
            Keep
          </Button>
          {erase.isError && <span role="alert" className="text-danger">{erase.error.message}</span>}
        </p>
      )}
      {notes.length > 0 && (
        <dl className="mt-3 space-y-3">
          {notes.map(([label, text]) => (
            <div key={label}>
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="break-words whitespace-pre-wrap">{text}</dd>
            </div>
          ))}
        </dl>
      )}
      {!notes.length && (
        <Button className="mt-3 min-h-10" onClick={onEdit}>
          Add notes
        </Button>
      )}
    </article>
  )
}
