import { Check, ChevronRight, Circle, CircleCheck, CircleDashed, ExternalLink, Lock } from 'lucide-react'
import { useId, useState } from 'react'
import { useResourceDone, useRoadmap, useTopicProgress } from '../api/hooks'
import type { Resource, RoadmapTopic, TopicStatus, TrackId } from '../api/types'
import { Meter } from '../components/charts'
import { ErrorNote, Loading, PageHeader, Panel, SectionTitle, TrackDot } from '../components/ui'
import { formatMinutes } from '../lib/dates'
import { defaultOpenTopic, hours, prettySlug, problemUrl, STATUS_LABELS, topicProgress } from '../lib/roadmap'
import { TRACKS } from '../lib/tracks'

export function Roadmap() {
  const roadmap = useRoadmap()
  if (roadmap.isError) return <ErrorNote error={roadmap.error} retry={() => roadmap.refetch()} />
  if (!roadmap.data) return <Loading />
  return (
    <>
      <PageHeader title="Roadmap" sub="Every track, topic and resource. Open a topic to check things off." />
      <Tree tracks={roadmap.data.tracks} />
    </>
  )
}

type Track = { id: TrackId; name: string; topics: RoadmapTopic[] }

function Tree({ tracks }: { tracks: Track[] }) {
  const [open, setOpen] = useState(
    () => new Set(tracks.map((t) => defaultOpenTopic(t.topics)).filter((id): id is string => !!id)),
  )
  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })

  return (
    <div className="space-y-10">
      {tracks.map((track) => {
        const done = track.topics.filter((t) => t.status === 'done' || t.done).length
        return (
          <section key={track.id}>
            <SectionTitle aside={`${done} of ${track.topics.length} done`}>
              <span className="flex items-center gap-2">
                <TrackDot color={TRACKS[track.id].color} />
                {track.name}
              </span>
            </SectionTitle>
            <Panel>
              <ul className="divide-y divide-line">
                {track.topics.map((t) => (
                  <TopicItem key={t.id} topic={t} track={track.id} open={open.has(t.id)} onToggle={() => toggle(t.id)} />
                ))}
              </ul>
            </Panel>
          </section>
        )
      })}
    </div>
  )
}

const STATUS_ICON = { not_started: Circle, in_progress: CircleDashed, done: CircleCheck }

function TopicItem({ topic, track, open, onToggle }: { topic: RoadmapTopic; track: TrackId; open: boolean; onToggle: () => void }) {
  const panelId = useId()
  const color = TRACKS[track].color
  const { done, total } = topicProgress(topic)
  const coding = topic.target !== undefined
  const Icon = STATUS_ICON[topic.status]
  const progressText = coding ? `${done}/${total} solved` : total ? `${done}/${total} resources` : 'Weekly drills'

  return (
    <li>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-sunken/60"
        >
          <ChevronRight aria-hidden className={`size-4 shrink-0 text-muted transition-transform ${open ? 'rotate-90' : ''}`} />
          <Icon
            aria-hidden
            className="size-4 shrink-0"
            style={{ color: topic.status === 'not_started' ? 'var(--muted)' : color }}
          />
          <span className="min-w-0 flex-1">
            <span className={`flex items-center gap-1.5 leading-snug ${topic.locked ? 'text-muted' : 'font-medium'}`}>
              <span className="min-w-0">
                {topic.name}
                {topic.locked && <Lock aria-hidden className="ml-1.5 inline size-3.5 align-[-0.1em]" />}
              </span>
            </span>
            <span className="block text-sm text-muted">
              {topic.locked ? 'Locked' : STATUS_LABELS[topic.status]}
              <span className="sm:hidden">, {progressText}</span>, {hours(topic.est_hours)}
            </span>
          </span>
          {total > 0 && (
            <span className="hidden w-36 shrink-0 items-center gap-3 sm:flex">
              <Meter value={done} max={total} color={topic.locked ? 'var(--muted)' : color} className="h-1.5 flex-1" />
              <span className="w-12 text-right text-sm text-muted tabular-nums">
                <span className="text-ink">{done}</span>/{total}
              </span>
            </span>
          )}
        </button>
      </h3>
      <div id={panelId} hidden={!open} className="space-y-5 px-4 pt-1 pb-5 sm:pl-[4.25rem]">
        {open && (
          <>
            {topic.locked && (
              <p className="flex gap-2 text-sm">
                <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
                <span>
                  Needs {listNames(topic.missing_prereqs)} first.{' '}
                  <span className="text-muted">You can still look around and start early.</span>
                </span>
              </p>
            )}
            <TopicControls topic={topic} />
            {topic.resources.length > 0 && (
              <div>
                <h4 className="mb-1 text-sm font-medium">Resources</h4>
                <ul>
                  {topic.resources.map((r) => (
                    <ResourceRow key={r.id} resource={r} color={color} />
                  ))}
                </ul>
              </div>
            )}
            {topic.problems && topic.problems.length > 0 && (
              <div>
                <h4 className="mb-1 text-sm font-medium">Problems</h4>
                <ul className="grid max-w-2xl gap-x-6 sm:grid-cols-2">
                  {topic.problems.map((slug) => (
                    <li key={slug}>
                      <a
                        href={problemUrl(slug)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-h-10 items-center gap-1.5 text-sm hover:underline"
                      >
                        {prettySlug(slug)}
                        <ExternalLink aria-hidden className="size-3 shrink-0 text-muted" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </li>
  )
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const segment =
  'flex min-h-10 items-center justify-center rounded-md px-3 text-sm text-muted peer-checked:bg-surface peer-checked:font-medium peer-checked:text-ink peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--t-coding)] hover:text-ink'

function TopicControls({ topic }: { topic: RoadmapTopic }) {
  const save = useTopicProgress()
  const name = useId()
  // Show what was just sent until the refetched roadmap agrees; fall back to the server's value on error.
  const shown = save.variables && (save.isPending || save.isSuccess) ? save.variables : topic
  const send = (status: TopicStatus, confidence: number | null) => save.mutate({ id: topic.id, status, confidence })

  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Status</legend>
        <div className="inline-flex rounded-lg bg-sunken p-1">
          {(Object.keys(STATUS_LABELS) as TopicStatus[]).map((s) => (
            <label key={s} className="relative">
              <input
                type="radio"
                name={`${name}-status`}
                className="peer sr-only"
                checked={shown.status === s}
                onChange={() => send(s, shown.confidence)}
              />
              <span className={segment}>{STATUS_LABELS[s]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Confidence</legend>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-sunken p-1">
            {[1, 2, 3, 4, 5].map((c) => (
              <label key={c} className="relative">
                <input
                  type="radio"
                  name={`${name}-confidence`}
                  aria-label={`Confidence ${c} of 5`}
                  className="peer sr-only"
                  checked={shown.confidence === c}
                  onChange={() => send(shown.status, c)}
                />
                <span aria-hidden className={`${segment} w-10 px-0 tabular-nums`}>
                  {c}
                </span>
              </label>
            ))}
          </div>
          {shown.confidence !== null && (
            <button
              type="button"
              onClick={() => send(shown.status, null)}
              className="min-h-10 rounded-lg px-2 text-sm text-muted hover:text-ink"
            >
              Clear
            </button>
          )}
        </div>
      </fieldset>
      <p role="status" className="min-h-10 content-center text-sm text-muted">
        {save.isPending && 'Saving…'}
      </p>
      {save.isError && (
        <p role="alert" className="basis-full text-sm text-danger">
          Couldn’t save: {save.error.message}
        </p>
      )}
    </div>
  )
}

function ResourceRow({ resource: r, color }: { resource: Resource; color: string }) {
  const mark = useResourceDone()
  const done = mark.variables && (mark.isPending || mark.isSuccess) ? mark.variables.done : r.done
  return (
    <li className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-start py-1.5">
      {r.repeat ? (
        <span className="pt-1.5 text-xs text-muted">Weekly</span>
      ) : (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={r.title}
          disabled={mark.isPending}
          onClick={() => mark.mutate({ id: r.id, done: !done })}
          className="-my-1 -ml-3 grid size-11 shrink-0 place-items-center disabled:opacity-60"
        >
          <span
            className="grid size-5 place-items-center rounded-md border-2 transition-colors"
            style={{ borderColor: color, background: done ? color : 'transparent' }}
          >
            {done && <Check aria-hidden className="size-3.5 text-white" strokeWidth={3.5} />}
          </span>
        </button>
      )}
      <div className="min-w-0 py-1">
        <div className={`leading-snug ${done ? 'text-muted' : ''}`}>
          {r.url ? (
            <a href={r.url} target="_blank" rel="noreferrer" className="hover:underline">
              {r.title}
              <ExternalLink aria-hidden className="ml-1 inline size-3 align-baseline text-muted" />
            </a>
          ) : (
            r.title
          )}
        </div>
        <div className="text-sm text-muted">
          {r.ref}
          {r.ref && ', '}
          {formatMinutes(r.est_minutes)}
          {r.repeat && ' each week'}
        </div>
        {mark.isError && (
          <p role="alert" className="mt-1 text-sm text-danger">
            Couldn’t save: {mark.error.message}
          </p>
        )}
      </div>
    </li>
  )
}
