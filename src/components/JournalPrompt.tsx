import { X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useJournal, useWriteEntry } from '../api/hooks'
import type { Outcome, Task } from '../api/types'
import { dueText, emptyEntry, OUTCOMES } from '../lib/journal'
import { OutcomeIcon } from './Outcome'
import { Button, IconButton } from './ui'

/** After a problem is ticked off: one tap says how it went, which decides when it comes back. */
export function JournalPrompt({ tasks }: { tasks: Task[] }) {
  const journal = useJournal().data
  const write = useWriteEntry()
  const [closed, setClosed] = useState<string[]>([])
  if (!journal) return null
  const entryToday = (slug: string) =>
    journal.problems.find((p) => p.slug === slug)?.attempts.find((a) => a.date === journal.today)

  const saved = write.data && write.variables && !closed.includes(write.variables.slug) ? write.variables.slug : undefined
  const asking = tasks
    .filter((t) => t.kind === 'lc_problem' && t.ref && t.status === 'done' && !closed.includes(t.ref) && !entryToday(t.ref))
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))[0]
  const bar = 'flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-now px-4 py-1.5 text-sm md:px-8'

  if (asking?.ref && asking.ref !== saved) {
    const slug = asking.ref
    const pick = (outcome: Outcome) => write.mutate({ slug, ...emptyEntry(journal.today), outcome })
    return (
      <div role="group" aria-label="How did it go?" className={bar}>
        <p className="min-w-0">
          How did <strong className="font-medium">{asking.title.replace(/^Review: /, '').replace(/ \((Easy|Medium|Hard)\)$/, '')}</strong> go?
        </p>
        <span className="flex flex-wrap items-center gap-1.5">
          {OUTCOMES.map((o) => (
            <Button key={o.id} className="max-sm:min-h-10" disabled={write.isPending} onClick={() => pick(o.id)}>
              <OutcomeIcon outcome={o.id} /> {o.label}
            </Button>
          ))}
          <IconButton label="Not now" className="max-sm:size-10" onClick={() => setClosed([...closed, slug])}>
            <X className="size-4" />
          </IconButton>
        </span>
        {write.isError && <span role="alert" className="text-danger">{write.error.message}</span>}
      </div>
    )
  }
  const problem = journal.problems.find((p) => p.slug === saved)
  if (!saved || !problem || !write.data) return null
  return (
    <p role="status" className={bar}>
      Saved. {dueText(problem.next_review, journal.today)}.
      <Link
        to={`/journal/${saved}?entry=${write.data.id}`}
        className="inline-flex min-h-9 items-center font-medium underline underline-offset-2 max-sm:min-h-10"
      >
        Add notes
      </Link>
      <IconButton label="Close" className="max-sm:size-10" onClick={() => setClosed([...closed, saved])}>
        <X className="size-4" />
      </IconButton>
    </p>
  )
}
