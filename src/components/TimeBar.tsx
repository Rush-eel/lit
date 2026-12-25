import type { Task } from '../api/types'
import { formatMinutes } from '../lib/dates'
import { minutesByTrack } from '../lib/tasks'
import { trackColor, trackName } from '../lib/tracks'

/** Planned time as one bar, a segment per track as wide as its minutes. */
export function TimeBar({ tasks, className = 'h-1.5' }: { tasks: Task[]; className?: string }) {
  const rows = minutesByTrack(tasks)
  if (!rows.length) return null
  return (
    <div
      role="img"
      aria-label={rows.map((r) => `${trackName(r.track)} ${formatMinutes(r.planned)}`).join(', ')}
      className={`flex gap-0.5 ${className}`}
    >
      {rows.map((r) => (
        <span
          key={r.track ?? 'personal'}
          title={`${trackName(r.track)}, ${formatMinutes(r.planned)}`}
          className="min-w-1 rounded-[1px]"
          style={{ flexGrow: r.planned, flexBasis: 0, background: trackColor(r.track) }}
        />
      ))}
    </div>
  )
}
