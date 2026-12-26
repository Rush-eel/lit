import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Meter } from '../components/charts'
import { Button, IconButton, inputClass, PageHeader, SectionTitle, selectClass, Tabs } from '../components/ui'
import { useRedoMistake, useRemoveMistake, useSaveMistake, type Mistake, type MistakeBody, type Sat, type Section } from './api'
import { isDue, SECTIONS, short, WHYS, worst } from './lib'
import { WithSat } from './parts'

export const SatMistakes = () => <WithSat>{(sat) => <Page sat={sat} />}</WithSat>

type Show = 'due' | 'open' | 'fixed'
const EMPTY: Record<Show, string> = {
  due: 'Nothing to redo today.',
  open: 'No mistakes yet. Add the ones from your next practice set and they come back until you fix them.',
  fixed: 'Get a mistake right three times and it moves here.',
}

function Page({ sat }: { sat: Sat }) {
  const { mistakes, today } = sat
  const lists: Record<Show, Mistake[]> = {
    due: mistakes.filter((m) => isDue(m, today)),
    open: mistakes.filter((m) => m.due !== null),
    fixed: mistakes.filter((m) => m.due === null),
  }
  const [picked, setPicked] = useState<Show>()
  const [adding, setAdding] = useState(false)
  const show = picked ?? (lists.due.length ? 'due' : 'open')
  const label = (text: string, id: Show) => (
    <>
      {text} <span className="ml-1 text-muted tabular-nums">{lists[id].length}</span>
    </>
  )
  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Mistakes">
        <Button variant="primary" className="min-h-10" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          <Plus aria-hidden className="size-4" /> Add a mistake
        </Button>
      </PageHeader>
      {adding && (
        <div className="border-b border-line bg-surface px-4 py-4 md:px-6">
          <MistakeForm sat={sat} onClose={() => setAdding(false)} />
        </div>
      )}
      <div className="ruled flex-1 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          <Tabs
            name="mistakes"
            label="Show"
            value={show}
            onChange={setPicked}
            items={[
              { id: 'due', label: label('To redo', 'due') },
              { id: 'open', label: label('Not fixed', 'open') },
              { id: 'fixed', label: label('Fixed', 'fixed') },
            ]}
          />
          <div role="tabpanel" id="mistakes-panel" aria-labelledby={`mistakes-tab-${show}`}>
            {lists[show].length ? (
              <ul className="divide-y divide-line border-b border-line">
                {lists[show].map((m) => (
                  <Row key={m.id} mistake={m} sat={sat} />
                ))}
              </ul>
            ) : (
              <p className="px-4 py-5 text-muted md:px-5">{EMPTY[show]}</p>
            )}
          </div>
        </div>
        <Patterns mistakes={lists.open} />
      </div>
    </div>
  )
}

function Row({ mistake: m, sat }: { mistake: Mistake; sat: Sat }) {
  const redo = useRedoMistake()
  const remove = useRemoveMistake()
  const [editing, setEditing] = useState(false)
  if (editing)
    return (
      <li className="px-4 py-4 md:px-5">
        <MistakeForm sat={sat} start={m} onClose={() => setEditing(false)} />
      </li>
    )
  const error = redo.error ?? remove.error
  const when = m.due === null ? 'Fixed' : isDue(m, sat.today) ? 'Redo it now' : `Redo ${short(m.due)}`
  return (
    <li className="px-4 py-3 md:px-5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{m.skill}</p>
          <p className="text-sm text-muted">
            {SECTIONS[m.section].name}. {WHYS.find((w) => w.id === m.why)?.label}. {when}
          </p>
          {m.source && <p className="mt-1 text-sm break-words">{m.source}</p>}
          {m.note && <p className="mt-1 text-sm break-words whitespace-pre-wrap">{m.note}</p>}
        </div>
        <IconButton label={`Edit ${m.skill}`} className="max-sm:size-10" onClick={() => setEditing(true)}>
          <Pencil className="size-4" />
        </IconButton>
        <IconButton label={`Delete ${m.skill}`} className="max-sm:size-10" onClick={() => remove.mutate(m.id)}>
          <Trash2 className="size-4" />
        </IconButton>
      </div>
      {isDue(m, sat.today) && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button className="min-h-10" disabled={redo.isPending} onClick={() => redo.mutate({ id: m.id, right: true })}>
            <Check aria-hidden className="size-4 text-good" /> Got it this time
          </Button>
          <Button className="min-h-10" disabled={redo.isPending} onClick={() => redo.mutate({ id: m.id, right: false })}>
            <X aria-hidden className="size-4 text-danger" /> Missed it again
          </Button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error.message}</p>}
    </li>
  )
}

function MistakeForm({ sat, start, onClose }: { sat: Sat; start?: Mistake; onClose: () => void }) {
  const save = useSaveMistake()
  const [body, setBody] = useState<MistakeBody>({
    section: start?.section ?? 'math',
    skill: start?.skill ?? sat.skills.math[0]!,
    why: start?.why ?? 'concept',
    source: start?.source ?? '',
    note: start?.note ?? '',
  })
  const set = (patch: Partial<MistakeBody>) => setBody({ ...body, ...patch })
  function submit(e: FormEvent) {
    e.preventDefault()
    save.mutate({ id: start?.id, ...body }, { onSuccess: onClose })
  }
  return (
    <form onSubmit={submit} aria-label={start ? 'Edit mistake' : 'New mistake'} className="max-w-2xl space-y-4 text-sm">
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <label>
          <span className="mb-1 block font-medium">Section</span>
          <select
            value={body.section}
            onChange={(e) => {
              const section = e.target.value as Section
              set({ section, skill: sat.skills[section][0]! })
            }}
            className={selectClass}
          >
            <option value="math">{SECTIONS.math.name}</option>
            <option value="rw">{SECTIONS.rw.name}</option>
          </select>
        </label>
        <label>
          <span className="mb-1 block font-medium">Skill</span>
          <select value={body.skill} onChange={(e) => set({ skill: e.target.value })} className={selectClass}>
            {sat.skills[body.section].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1 block font-medium">Why</span>
          <select value={body.why} onChange={(e) => set({ why: e.target.value as MistakeBody['why'] })} className={selectClass}>
            {WHYS.map((w) => (
              <option key={w.id} value={w.id}>{w.label}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block font-medium">Where to find it again</span>
        <input
          value={body.source}
          maxLength={200}
          placeholder="Test, module and question, or a link"
          onChange={(e) => set({ source: e.target.value })}
          className={inputClass}
        />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">What to do next time</span>
        <textarea
          rows={3}
          maxLength={4000}
          value={body.note}
          onChange={(e) => set({ note: e.target.value })}
          className={`${inputClass} block py-2 leading-normal`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" className="min-h-10 px-4" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save mistake'}
        </Button>
        <Button variant="ghost" className="min-h-10" onClick={onClose}>Cancel</Button>
        {save.isError && <p role="alert" className="text-danger">{save.error.message}</p>}
      </div>
    </form>
  )
}

function Patterns({ mistakes }: { mistakes: Mistake[] }) {
  const skills = worst(mistakes, 'skill')
  const top = skills[0]?.count ?? 1
  const why = worst(mistakes, 'why')[0]
  return (
    <section>
      <SectionTitle>Where points go</SectionTitle>
      {skills.length ? (
        <div className="px-4 py-4 text-sm md:px-5">
          <ul className="space-y-3">
            {skills.map((s) => (
              <li key={s.value}>
                <span className="mb-1 flex justify-between gap-3">
                  {s.value} <span className="text-muted tabular-nums">{s.count}</span>
                </span>
                <Meter value={s.count} max={top} color={SECTIONS[s.section].color} />
              </li>
            ))}
          </ul>
          {why && <p className="mt-4 text-muted">Most common reason: {WHYS.find((w) => w.id === why.value)?.label.toLowerCase()}</p>}
        </div>
      ) : (
        <p className="px-4 py-4 text-sm text-muted md:px-5">Your weakest skills show up here as you add mistakes.</p>
      )}
    </section>
  )
}
