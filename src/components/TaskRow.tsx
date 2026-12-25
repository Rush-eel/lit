import { Check, ExternalLink, NotebookPen, Pencil, SkipForward, Trash2, Undo2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useDeleteTask, useUpdateTask } from '../api/hooks'
import type { Task, TaskPatch } from '../api/types'
import { formatMinutes } from '../lib/dates'
import { trackColor, trackName } from '../lib/tracks'
import { Button, IconButton, inputClass } from './ui'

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

const ICON = 'max-sm:size-10'

/**
 * One task with its checkbox. With `editable`, a pencil opens an inline editor for the title,
 * time estimate and date; `orderFor(date)` gives the sort_order for a task moved to `date`.
 */
export function TaskRow({
  task,
  editable = false,
  orderFor,
}: {
  task: Task
  editable?: boolean
  orderFor?: (date: string) => number
}) {
  const update = useUpdateTask()
  const remove = useDeleteTask()
  const [editing, setEditing] = useState(false)
  const skipped = task.status === 'skipped'
  const quiet = task.status !== 'todo'
  if (editing) return <TaskEditor task={task} orderFor={orderFor} close={() => setEditing(false)} />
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
      {task.kind === 'lc_problem' && task.ref && task.status === 'done' && (
        <Link
          to={`/journal/${task.ref}`}
          aria-label={`Journal for ${task.title}`}
          title={`Journal for ${task.title}`}
          className="grid size-9 shrink-0 place-items-center rounded-md text-muted hover:bg-sunken hover:text-ink max-sm:size-10"
        >
          <NotebookPen className="size-4" />
        </Link>
      )}
      {editable && (
        <IconButton label={`Edit ${task.title}`} className={ICON} onClick={() => setEditing(true)}>
          <Pencil className="size-4" />
        </IconButton>
      )}
      {task.kind === 'custom' ? (
        <IconButton label={`Delete ${task.title}`} className={ICON} onClick={() => remove.mutate(task.id)}>
          <Trash2 className="size-4" />
        </IconButton>
      ) : skipped ? (
        <IconButton
          label={`Restore ${task.title}`}
          className={ICON}
          onClick={() => update.mutate({ id: task.id, status: 'todo' })}
        >
          <Undo2 className="size-4" />
        </IconButton>
      ) : (
        task.status === 'todo' && (
          <IconButton
            label={`Skip ${task.title}`}
            className={ICON}
            onClick={() => update.mutate({ id: task.id, status: 'skipped' })}
          >
            <SkipForward className="size-4" />
          </IconButton>
        )
      )}
    </li>
  )
}

export function TaskEditor({
  task,
  orderFor,
  close,
}: {
  task: Task
  orderFor?: (date: string) => number
  close: () => void
}) {
  const update = useUpdateTask()
  const [title, setTitle] = useState(task.title)
  const [minutes, setMinutes] = useState(String(task.est_minutes))
  const [date, setDate] = useState(task.date)
  const mins = Number(minutes)
  const valid = !!title.trim() && Number.isInteger(mins) && mins > 0 && mins <= 600 && !!date

  function save(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    const patch: TaskPatch = {}
    if (title.trim() !== task.title) patch.title = title.trim()
    if (mins !== task.est_minutes) patch.est_minutes = mins
    if (date !== task.date) {
      patch.date = date
      if (orderFor) patch.sort_order = orderFor(date)
    }
    if (Object.keys(patch).length) update.mutate({ id: task.id, ...patch })
    close()
  }

  return (
    <li className="px-4 py-3">
      <form
        onSubmit={save}
        onKeyDown={(e) => e.key === 'Escape' && close()}
        aria-label={`Edit ${task.title}`}
        className="space-y-2"
      >
        <input
          aria-label="Title"
          autoFocus
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputClass}
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-muted">
            Minutes
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={600}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className={`${inputClass} w-20`}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-muted">
            Date
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`${inputClass} w-auto`}
            />
          </label>
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" className="min-h-10" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" className="min-h-10" disabled={!valid}>
              Save
            </Button>
          </div>
        </div>
      </form>
    </li>
  )
}
