import { Check, CircleCheck, ExternalLink, Lock } from 'lucide-react'
import { useId, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { useResourceDone, useRoadmap, useTopicProgress } from '../api/hooks'
import type { Resource, Roadmap as RoadmapData, RoadmapTopic, TopicStatus, TrackId } from '../api/types'
import { Meter } from '../components/charts'
import { ErrorNote, Loading, PageHeader, SectionTitle, Tabs, TrackDot } from '../components/ui'
import { formatMinutes } from '../lib/dates'
import { defaultOpenTopic, hours, prettySlug, problemUrl, STATUS_LABELS, topicProgress } from '../lib/roadmap'
import { TRACKS } from '../lib/tracks'

export function Roadmap() {
  const roadmap = useRoadmap()
  if (roadmap.isError)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote error={roadmap.error} retry={() => roadmap.refetch()} />
      </div>
    )
  if (!roadmap.data) return <Loading />
  const { tracks } = roadmap.data
  const count = tracks.reduce((n, t) => n + t.topics.length, 0)
  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Roadmap" sub={`${count} topics across ${tracks.length} tracks`} />
      {tracks.length > 0 && <Board tracks={tracks} />}
    </div>
  )
}

type Track = RoadmapData['tracks'][number]
type Placed = { topic: RoadmapTopic; track: TrackId }

const isDone = (t: RoadmapTopic) => t.status === 'done' || t.done

/** Wide screens show the topic beside the grid; narrower ones open it under the tapped topic. */
const WIDE = '(min-width: 64rem)'
function useWide() {
  return useSyncExternalStore(
    (onChange) => {
      if (!window.matchMedia) return () => {}
      const m = window.matchMedia(WIDE)
      m.addEventListener('change', onChange)
      return () => m.removeEventListener('change', onChange)
    },
    () => window.matchMedia?.(WIDE).matches ?? false,
  )
}

function Board({ tracks }: { tracks: Track[] }) {
  const [params, setParams] = useSearchParams()
  const wide = useWide()
  const [closed, setClosed] = useState(false)
  const track = tracks.find((t) => t.id === params.get('track')) ?? tracks[0]!
  const selected =
    track.topics.find((t) => t.id === params.get('topic')) ??
    track.topics.find((t) => t.id === defaultOpenTopic(track.topics)) ??
    track.topics[0]
  const all: Placed[] = tracks.flatMap((t) => t.topics.map((topic) => ({ topic, track: t.id })))
  const detailId = 'topic-detail'
  const open = selected && (wide || !closed) ? selected : undefined

  const go = (trackId: TrackId, topicId?: string) => {
    setClosed(false)
    setParams(
      (p) => {
        p.set('track', trackId)
        if (topicId) p.set('topic', topicId)
        else p.delete('topic')
        return p
      },
      { replace: true },
    )
  }
  const jump = (to: Placed) => {
    go(to.track, to.topic.id)
    requestAnimationFrame(() => document.getElementById(`topic-${to.topic.id}`)?.scrollIntoView?.({ block: 'nearest' }))
  }
  const tap = (t: RoadmapTopic) => {
    if (t.id === selected?.id) setClosed((c) => !c)
    else go(track.id, t.id)
  }

  const detail = open && (
    <TopicDetail key={open.id} id={detailId} topic={open} track={track.id} all={all} onJump={jump} />
  )
  const topics = track.topics

  return (
    <>
      <Tabs
        name="track"
        label="Tracks"
        value={track.id}
        onChange={(id) => go(id)}
        items={tracks.map((t) => ({
          id: t.id,
          color: TRACKS[t.id].color,
          label: (
            <span className="flex items-center gap-2">
              <TrackDot color={TRACKS[t.id].color} className="size-2" />
              {TRACKS[t.id].short}
              <span className="text-muted tabular-nums">
                {t.topics.filter(isDone).length}/{t.topics.length}
              </span>
            </span>
          ),
        }))}
      />
      <div
        role="tabpanel"
        id="track-panel"
        aria-labelledby={`track-tab-${track.id}`}
        className="ruled flex-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
      >
        <div>
          <ul className="ruled border-b border-line lg:grid-cols-2">
            {topics.map((t) => (
              <TopicTile
                key={t.id}
                topic={t}
                color={TRACKS[track.id].color}
                open={open?.id === t.id}
                selected={selected?.id === t.id}
                controls={detailId}
                onSelect={() => tap(t)}
              >
                {!wide && open?.id === t.id && detail}
              </TopicTile>
            ))}
            {topics.length % 2 === 1 && <li aria-hidden className="hidden lg:block" />}
          </ul>
        </div>
        {wide && <div>{detail}</div>}
      </div>
    </>
  )
}

function TopicTile({
  topic,
  color,
  open,
  selected,
  controls,
  onSelect,
  children,
}: {
  topic: RoadmapTopic
  color: string
  open: boolean
  selected: boolean
  controls: string
  onSelect: () => void
  children?: ReactNode
}) {
  const { done, total } = topicProgress(topic)
  // The detail opening right below already lists every resource.
  const preview = topic.target === undefined && !children ? topic.resources.slice(0, 3) : []
  return (
    <li>
      <h3 className="lg:h-full">
        <button
          type="button"
          id={`topic-${topic.id}`}
          aria-expanded={open}
          aria-controls={open ? controls : undefined}
          onClick={onSelect}
          className={`flex w-full flex-col scroll-mt-2 px-4 text-wrap lg:h-full py-3 text-left md:px-5 ${
            selected ? 'bg-now' : topic.locked ? 'bg-sunken hover:bg-now/60' : 'hover:bg-sunken'
          }`}
          style={selected ? { boxShadow: `inset 3px 0 0 ${color}` } : undefined}
        >
          <span className="flex items-baseline justify-between gap-3">
            <span className={`min-w-0 leading-snug ${topic.locked ? 'text-muted' : 'font-medium'}`}>
              {topic.name}
              {isDone(topic) && (
                <>
                  <CircleCheck aria-hidden className="ml-1.5 inline size-4 align-[-0.15em]" style={{ color }} />
                  <span className="sr-only">, done</span>
                </>
              )}
            </span>
            <span className="shrink-0 text-sm text-muted tabular-nums">
              {topic.locked ? 'Locked' : total ? `${done}/${total}` : 'Weekly'}
            </span>
          </span>
          {total > 0 && (
            <Meter value={done} max={total} color={topic.locked ? 'var(--muted)' : color} className="mt-2 h-1.5" />
          )}
          {preview.length > 0 && (
            <span
              aria-hidden
              className="mt-2 block space-y-1 border-l-2 border-line pl-3 text-sm leading-snug text-muted"
            >
              {preview.map((r) => (
                <span key={r.id} className="block">
                  {r.title}
                </span>
              ))}
            </span>
          )}
        </button>
      </h3>
      {children}
    </li>
  )
}

function TopicDetail({
  id,
  topic,
  track,
  all,
  onJump,
}: {
  id: string
  topic: RoadmapTopic
  track: TrackId
  all: Placed[]
  onJump: (to: Placed) => void
}) {
  const color = TRACKS[track].color
  const { done, total } = topicProgress(topic)
  const coding = topic.target !== undefined
  const opens = all.filter((x) => x.topic.missing_prereqs.includes(topic.name))
  const facts = [
    coding ? `${done} of ${total} solved` : total ? `${done} of ${total} resources done` : 'Weekly drills',
    coding && topic.importance !== undefined && `contest weight ${topic.importance} of 5`,
    `about ${hours(topic.est_hours)}`,
  ].filter(Boolean)

  return (
    <section id={id} aria-label={topic.name} className="min-w-0 border-t border-line lg:border-t-0">
      <div className="border-b border-line bg-now px-4 py-4 md:px-6">
        <h2 className="text-3xl leading-tight md:text-4xl">{topic.name}</h2>
        <p className="mt-1 text-sm text-muted">{facts.join(', ')}</p>
        {total > 0 && <Meter value={done} max={total} color={color} className="mt-3 h-1.5" />}
      </div>
      {topic.locked && (
        <p className="flex gap-2 border-b border-line px-4 py-2.5 text-sm md:px-6">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
          <span>
            Needs {listNames(topic.missing_prereqs)} first.{' '}
            <span className="text-muted">You can still look around and start early.</span>
          </span>
        </p>
      )}
      <TopicControls topic={topic} />
      {topic.resources.length > 0 && (
        <>
          <SectionTitle>Resources</SectionTitle>
          <ul className="divide-y divide-line border-b border-line">
            {topic.resources.map((r) => (
              <ResourceRow key={r.id} resource={r} color={color} />
            ))}
          </ul>
        </>
      )}
      {topic.problems && topic.problems.length > 0 && (
        <>
          <SectionTitle>Problems</SectionTitle>
          <ul className="divide-y divide-line border-b border-line">
            {topic.problems.map((slug) => (
              <li key={slug}>
                <a
                  href={problemUrl(slug)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-10 items-center gap-3 px-4 py-2 hover:bg-sunken md:px-6"
                >
                  <span className="min-w-0 flex-1">{prettySlug(slug)}</span>
                  <span className="flex shrink-0 items-center gap-1 text-sm text-muted">
                    LeetCode <ExternalLink aria-hidden className="size-3" />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {opens.length > 0 && (
        <>
          <SectionTitle aside="Needs this topic first">Opens up next</SectionTitle>
          <ul className="divide-y divide-line border-b border-line">
            {opens.map((x) => (
              <li key={x.topic.id}>
                <button
                  type="button"
                  onClick={() => onJump(x)}
                  className="flex min-h-10 w-full items-center gap-2 px-4 py-2 text-left hover:bg-sunken md:px-6"
                >
                  {x.track !== track && <TrackDot color={TRACKS[x.track].color} className="size-2" />}
                  <span className="min-w-0 flex-1 font-medium">{x.topic.name}</span>
                  <span className="shrink-0 text-sm text-muted">
                    {x.track !== track && `${TRACKS[x.track].short}, `}about {hours(x.topic.est_hours)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const segment =
  'flex min-h-10 items-center justify-center rounded-md border border-line bg-surface px-3 text-sm hover:border-ink peer-checked:border-ink peer-checked:bg-ink peer-checked:font-medium peer-checked:text-bg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--t-coding)]'

function TopicControls({ topic }: { topic: RoadmapTopic }) {
  const save = useTopicProgress()
  const name = useId()
  // Show what was just sent until the refetched roadmap agrees; fall back to the server's value on error.
  const shown = save.variables && (save.isPending || save.isSuccess) ? save.variables : topic
  const send = (status: TopicStatus, confidence: number | null) => save.mutate({ id: topic.id, status, confidence })

  return (
    <div className="ruled border-b border-line">
      <div className="px-4 py-3 md:px-6">
        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">Status</legend>
          <div className="flex flex-wrap gap-2">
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
      </div>
      <div className="px-4 py-3 md:px-6">
        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">Confidence</legend>
          <div className="flex flex-wrap items-center gap-2">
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
            {shown.confidence !== null && (
              <button
                type="button"
                onClick={() => send(shown.status, null)}
                className="min-h-10 rounded-md px-2 text-sm text-muted hover:text-ink"
              >
                Clear
              </button>
            )}
            <span role="status" className="text-sm text-muted">
              {save.isPending && 'Saving…'}
            </span>
          </div>
        </fieldset>
      </div>
      {save.isError && (
        <p role="alert" className="px-4 py-2 text-sm text-danger md:px-6">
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
    <li className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-x-2 py-1.5 pr-4 pl-2 md:pr-6 md:pl-4">
      {r.repeat ? (
        <span className="pt-2 text-center text-xs text-muted">Weekly</span>
      ) : (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={r.title}
          disabled={mark.isPending}
          onClick={() => mark.mutate({ id: r.id, done: !done })}
          className="grid size-10 shrink-0 place-items-center disabled:opacity-60"
        >
          <span
            className="grid size-5 place-items-center rounded-md border-2 transition-colors"
            style={{
              borderColor: color,
              background: done ? color : 'transparent',
            }}
          >
            {done && <Check aria-hidden className="size-3.5 text-surface" strokeWidth={3.5} />}
          </span>
        </button>
      )}
      <div className="min-w-0 py-2">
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
        {r.ref && r.ref !== r.title && <div className="text-sm text-muted">{r.ref}</div>}
        {mark.isError && (
          <p role="alert" className="mt-1 text-sm text-danger">
            Couldn’t save: {mark.error.message}
          </p>
        )}
      </div>
      <span className="py-2 text-sm text-muted tabular-nums">
        {formatMinutes(r.est_minutes)}
        {r.repeat && ' a week'}
      </span>
    </li>
  )
}
