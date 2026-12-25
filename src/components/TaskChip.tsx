import type { Task } from '../api/types'
import { formatMinutes } from '../lib/dates'
import { trackColor, trackName } from '../lib/tracks'

/** A one-line task label with a track-coloured left edge. Done tasks are struck through and faded. */
export function TaskChip({ task }: { task: Task }) {
  const color = trackColor(task.track)
  const done = task.status === 'done'
  return (
    <span
      title={`${task.title}. ${trackName(task.track)}, ${formatMinutes(task.est_minutes)}${done ? ', done' : ''}`}
      className={`block truncate rounded-[2px] border-l-[3px] px-1.5 py-0.5 text-xs leading-snug ${done ? 'line-through opacity-55' : ''}`}
      style={{ borderColor: color, background: `color-mix(in srgb, ${color} 10%, var(--surface))` }}
    >
      {task.title}
      {done && <span className="sr-only">, done</span>}
    </span>
  )
}

/** A task's track as a small coloured mark, for grids too narrow for names. */
export function TrackMark({ task }: { task: Task }) {
  return (
    <span
      aria-hidden
      className={`h-1 w-2.5 rounded-[1px] ${task.status === 'done' ? 'opacity-45' : ''}`}
      style={{ background: trackColor(task.track) }}
    />
  )
}
