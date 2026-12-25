import { RefreshCw } from 'lucide-react'
import { useSync } from '../api/hooks'
import type { SyncRun } from '../api/types'
import { timeAgo } from '../lib/dates'

function label(last: SyncRun | null) {
  if (!last) return 'LeetCode not synced yet'
  if (last.status === 'running') return `Sync started ${timeAgo(last.started_at)}`
  if (last.status === 'error') return `Sync failed ${timeAgo(last.started_at)}`
  return `Synced ${timeAgo(last.finished_at ?? last.started_at)}`
}

/** When LeetCode was last read, and a button to read it now. */
export function SyncStatus({ last }: { last: SyncRun | null }) {
  const sync = useSync()
  return (
    <div className="text-sm text-muted">
      <button
        type="button"
        onClick={() => sync.mutate()}
        disabled={sync.isPending}
        title="Sync LeetCode now"
        className="-mx-1.5 inline-flex min-h-9 items-center gap-2 rounded-md px-1.5 text-left hover:text-ink"
      >
        <RefreshCw aria-hidden className={`size-3.5 shrink-0 ${sync.isPending ? 'animate-spin' : ''}`} />
        <span>
          {sync.isPending ? 'Syncing…' : label(last)}
          <span className="sr-only">. Sync now</span>
        </span>
      </button>
      {sync.isError && <p role="alert" className="mt-1 text-danger">{sync.error.message}</p>}
    </div>
  )
}
