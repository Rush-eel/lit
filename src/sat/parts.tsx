import { Check, ExternalLink } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ErrorNote, Loading } from '../components/ui'
import { formatMinutes } from '../lib/dates'
import { useSat, useTickTask, type Sat, type SatTask } from './api'
import { pageFor, SECTIONS } from './lib'

/** Loads the SAT data for a page. */
export function WithSat({ children }: { children: (sat: Sat) => ReactNode }) {
  const sat = useSat()
  if (sat.data) return children(sat.data)
  if (sat.isError)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote error={sat.error} retry={() => sat.refetch()} />
      </div>
    )
  return <Loading />
}

export function SatTaskRow({ task, when }: { task: SatTask; when?: string }) {
  const tick = useTickTask()
  const { name, color } = SECTIONS[task.section]
  const page = pageFor(task)
  return (
    <li className="flex items-start gap-3 py-2.5 pr-4 pl-4 md:pl-5">
      <button
        type="button"
        role="checkbox"
        aria-checked={task.done}
        aria-label={task.title}
        onClick={() => tick.mutate({ id: task.id, done: !task.done })}
        className="-m-2.5 mt-[-9px] grid size-11 shrink-0 place-items-center"
      >
        <span
          className="grid size-5 place-items-center rounded-md border-2 transition-colors"
          style={{ borderColor: color, background: task.done ? color : 'transparent' }}
        >
          {task.done && <Check aria-hidden className="size-3.5 text-white" strokeWidth={3.5} />}
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <div className={`leading-snug ${task.done ? 'text-muted' : 'font-medium'}`}>
          {task.url ? (
            <a href={task.url} target="_blank" rel="noreferrer" className="hover:underline">
              {task.title}
              <ExternalLink aria-hidden className="ml-1 inline size-3 align-baseline text-muted" />
            </a>
          ) : page ? (
            <Link to={page} className="underline decoration-line underline-offset-4 hover:decoration-ink">
              {task.title}
            </Link>
          ) : (
            task.title
          )}
        </div>
        <div className="text-sm text-muted">
          {when && `${when}. `}
          {name}, {formatMinutes(task.minutes)}
        </div>
        {task.note && !task.done && <p className="mt-0.5 text-sm">{task.note}</p>}
      </div>
    </li>
  )
}
