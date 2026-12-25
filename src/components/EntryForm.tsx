import { useId, useState, type FormEvent } from 'react'
import type { EntryBody } from '../api/types'
import { OUTCOMES } from '../lib/journal'
import { OutcomeIcon } from './Outcome'
import { Button, inputClass } from './ui'

const NOTES = [
  { key: 'struggle', label: 'Where did you struggle?', hint: 'The step where you slowed down or went wrong' },
  { key: 'improve', label: 'What would you do differently next time?', hint: 'A habit, a check, or a pattern to look for' },
  { key: 'idea', label: 'The key idea, in your own words', hint: 'Enough to rebuild the solution from memory' },
] as const

/** Writes or edits one journal entry. */
export function EntryForm({
  start,
  today,
  saving,
  error,
  onSave,
  onCancel,
}: {
  start: EntryBody
  today: string
  saving: boolean
  error?: string
  onSave: (body: EntryBody) => void
  onCancel?: () => void
}) {
  const [body, setBody] = useState(start)
  const [tries, setTries] = useState(String(start.tries))
  const [minutes, setMinutes] = useState(start.minutes === null ? '' : String(start.minutes))
  const name = useId()
  const set = (patch: Partial<EntryBody>) => setBody({ ...body, ...patch })

  function save(e: FormEvent) {
    e.preventDefault()
    onSave({ ...body, tries: Number(tries), minutes: minutes ? Number(minutes) : null })
  }

  return (
    <form onSubmit={save} aria-label="Journal entry" className="space-y-4">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">How did it go?</legend>
        <div className="flex flex-wrap gap-2">
          {OUTCOMES.map((o) => (
            <label key={o.id} className="relative">
              <input
                type="radio"
                name={name}
                className="peer sr-only"
                checked={body.outcome === o.id}
                onChange={() => set({ outcome: o.id })}
              />
              <span className="flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-sm peer-checked:border-ink peer-checked:bg-now peer-checked:font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--t-coding)] hover:border-ink">
                <OutcomeIcon outcome={o.id} /> {o.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Attempts</span>
          <input
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={99}
            value={tries}
            onChange={(e) => setTries(e.target.value)}
            className={`${inputClass} w-24`}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Minutes <span className="font-normal text-muted">(optional)</span></span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={600}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            className={`${inputClass} w-28`}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Day</span>
          <input
            type="date"
            required
            max={today}
            value={body.date}
            onChange={(e) => set({ date: e.target.value })}
            className={`${inputClass} w-auto`}
          />
        </label>
      </div>
      {NOTES.map((n) => (
        <label key={n.key} className="block text-sm">
          <span className="mb-1 block font-medium">{n.label}</span>
          <textarea
            rows={3}
            maxLength={4000}
            placeholder={n.hint}
            value={body[n.key]}
            onChange={(e) => set({ [n.key]: e.target.value })}
            className={`${inputClass} block py-2 leading-normal`}
          />
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" className="min-h-10 px-4" disabled={saving}>
          {saving ? 'Saving…' : 'Save entry'}
        </Button>
        {onCancel && (
          <Button variant="ghost" className="min-h-10" onClick={onCancel}>
            Cancel
          </Button>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </form>
  )
}
