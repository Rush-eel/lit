import { Check, ExternalLink, SkipForward, Trash2, Undo2 } from 'lucide-react'
import { useDeleteTask, useUpdateTask } from '../api/hooks'
import type { Task } from '../api/types'
import { formatMinutes } from '../lib/dates'
import { trackColor, trackName } from '../lib/tracks'
import { IconButton } from './ui'

export function TaskCheck({ task }: { task: Task }) {
  const update = useUpdateTask()
  const done = task.status === 'done'
  const color = trackColor(task.track)
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={task.title}
      onClick={() => update.mutate({ id: task.id, status: done ? 'todo' : 'done' })}
      className="-m-2.5 grid size-11 shrink-0 place-items-center"
    >
      <span
        className="grid size-5 place-items-center rounded-md border-2 transition-colors"
        style={{ borderColor: color, background: done ? color : 'transparent' }}
      >
        {done && <Check aria-hidden className="size-3.5 text-white" strokeWidth={3.5} />}
      </span>
    </button>
  )
}

export function TaskRow({ task }: { task: Task }) {
  const update = useUpdateTask()
  const remove = useDeleteTask()
  const skipped = task.status === 'skipped'
  const quiet = task.status !== 'todo'
  return (
    <li className="flex items-center gap-3 py-2.5 pr-2 pl-4">
      <TaskCheck task={task} />
      <div className="min-w-0 flex-1">
        <div className={`leading-snug ${quiet ? 'text-muted' : 'font-medium'} ${skipped ? 'line-through' : ''}`}>
          {task.url ? (
            <a href={task.url} target="_blank" rel="noreferrer" className="hover:underline">
              {task.title}
              <ExternalLink aria-hidden className="ml-1 inline size-3 align-baseline text-muted" />
            </a>
          ) : (
            task.title
          )}
        </div>
        <div className="text-sm text-muted">
          {trackName(task.track)}, {formatMinutes(task.est_minutes)}
          {skipped && ', skipped'}
        </div>
      </div>
      {task.kind === 'custom' ? (
        <IconButton label={`Delete ${task.title}`} onClick={() => remove.mutate(task.id)}>
          <Trash2 className="size-4" />
        </IconButton>
      ) : skipped ? (
        <IconButton label={`Restore ${task.title}`} onClick={() => update.mutate({ id: task.id, status: 'todo' })}>
          <Undo2 className="size-4" />
        </IconButton>
      ) : (
        task.status === 'todo' && (
          <IconButton label={`Skip ${task.title}`} onClick={() => update.mutate({ id: task.id, status: 'skipped' })}>
            <SkipForward className="size-4" />
          </IconButton>
        )
      )}
    </li>
  )
}
