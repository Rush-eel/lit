import type { Task } from '../api/types'
import { formatMinutes } from '../lib/dates'
import { totals } from '../lib/tasks'
import { trackColor } from '../lib/tracks'

/** One block per task, as wide as its time estimate; blocks fill in as tasks are finished. */
export function TimeBar({ tasks, className = 'h-3' }: { tasks: Task[]; className?: string }) {
  const shown = tasks.filter((t) => t.status !== 'skipped')
  const { planned, done } = totals(shown)
  if (!planned) return null
  return (
    <div
      role="img"
      aria-label={`${formatMinutes(done)} of ${formatMinutes(planned)} done`}
      className={`flex gap-0.5 ${className}`}
    >
      {shown.map((t) => (
        <span
          key={t.id}
          title={`${t.title} · ${formatMinutes(t.est_minutes)}`}
          className="min-w-1 rounded-[3px] transition-[background] duration-300"
          style={{
            flexGrow: t.est_minutes,
            flexBasis: 0,
            background:
              t.status === 'done'
                ? trackColor(t.track)
                : `color-mix(in srgb, ${trackColor(t.track)} 24%, var(--surface))`,
          }}
        />
      ))}
    </div>
  )
}
