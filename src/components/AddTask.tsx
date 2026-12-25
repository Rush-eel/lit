import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useCreateTask } from '../api/hooks'
import type { TrackId } from '../api/types'
import { TRACK_IDS, TRACKS } from '../lib/tracks'
import { Button, ErrorNote, inputClass, selectClass } from './ui'

export function AddTask({ date }: { date: string }) {
  const create = useCreateTask()
  const [title, setTitle] = useState('')
  const [minutes, setMinutes] = useState(30)
  const [track, setTrack] = useState<TrackId | ''>('')

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    create.mutate(
      { title: title.trim(), date, est_minutes: minutes, track: track || null },
      { onSuccess: () => setTitle('') },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Task name"
          placeholder="Add a task"
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={`${inputClass} basis-full sm:flex-1 sm:basis-48`}
        />
        <select
          aria-label="Track"
          value={track}
          onChange={(e) => setTrack(e.target.value as TrackId | '')}
          className={`${selectClass} flex-1 sm:flex-none`}
        >
          <option value="">Personal</option>
          {TRACK_IDS.map((id) => (
            <option key={id} value={id}>
              {TRACKS[id].short}
            </option>
          ))}
        </select>
        <select
          aria-label="Time estimate"
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
          className={`${selectClass} flex-1 sm:flex-none`}
        >
          {[15, 30, 45, 60, 90, 120].map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
        <Button type="submit" className="min-h-10" disabled={!title.trim() || create.isPending}>
          <Plus aria-hidden className="size-4" /> Add
        </Button>
      </div>
      {create.isError && <ErrorNote error={create.error} />}
    </form>
  )
}
