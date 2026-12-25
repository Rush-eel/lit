import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useProgress, useRoadmap, useToday } from '../api/hooks'
import type { Progress as ProgressData, Roadmap } from '../api/types'
import { JourneyMap } from '../components/JourneyMap'
import { SolvedLine, TopicBars, TopicDunes } from '../components/ProgressCharts'
import { ErrorNote, Loading, PageHeader, SectionTitle, selectClass, Stats, Tabs, TrackDot } from '../components/ui'
import { defaultSeriesTopic, sortTopicBars, topicSeries } from '../lib/progress'
import { topicProgress } from '../lib/roadmap'
import { TRACKS } from '../lib/tracks'

const TABS = [
  { id: 'overview', label: 'Coding' },
  { id: 'topics', label: 'Coding targets' },
  { id: 'quant', label: 'Quant tracks' },
  { id: 'journey', label: 'Journey' },
] as const
type Tab = (typeof TABS)[number]['id']

export function Progress() {
  const progress = useProgress()
  const today = useToday(false)
  const roadmap = useRoadmap()
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'overview'
  const pick = (id: Tab) =>
    setParams(
      (p) => {
        if (id === 'overview') p.delete('tab')
        else p.set('tab', id)
        return p
      },
      { replace: true },
    )

  if (progress.isError || today.isError)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote
          error={progress.error ?? today.error}
          retry={() => {
            progress.refetch()
            today.refetch()
          }}
        />
      </div>
    )
  if (!progress.data || !today.data) return <Loading />
  const p = progress.data
  const date = today.data.date

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Progress" />
      <Tabs name="progress" label="Progress views" items={[...TABS]} value={tab} onChange={pick} />
      <div role="tabpanel" id="progress-panel" aria-labelledby={`progress-tab-${tab}`} className="flex flex-1 flex-col">
        {tab === 'overview' && <Coding data={p} />}
        {tab === 'journey' && <JourneyMap today={date} />}
        {tab === 'topics' && <CodingTopics data={p} />}
        {tab === 'quant' &&
          (roadmap.isError ? (
            <div className="p-4 md:p-6">
              <ErrorNote error={roadmap.error} retry={() => roadmap.refetch()} />
            </div>
          ) : roadmap.data ? (
            <QuantTracks data={p} roadmap={roadmap.data} />
          ) : (
            <Loading />
          ))}
      </div>
    </div>
  )
}

/** The ruled grid stretches to the foot of the page, so it never ends in a loose gap. */
const fill = 'flex-1'

function Coding({ data: p }: { data: ProgressData }) {
  return (
    <>
      <Stats
        label="Solved"
        items={[
          { label: 'Problems solved', value: p.solved.All.toLocaleString('en-US') },
          { label: 'Easy', value: p.solved.Easy.toLocaleString('en-US') },
          { label: 'Medium', value: p.solved.Medium.toLocaleString('en-US') },
          { label: 'Hard', value: p.solved.Hard.toLocaleString('en-US') },
        ]}
      />
      <section className={`bg-band px-3 pt-3 pb-4 md:px-5 ${fill}`}>
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3 px-1.5">
          <h2 className="text-2xl">Coding topics</h2>
          <p className="text-sm text-muted">Each dune is a topic, and it fills with sand as you solve.</p>
        </div>
        <TopicDunes topics={p.topics} />
      </section>
    </>
  )
}

function CodingTopics({ data }: { data: ProgressData }) {
  const topics = sortTopicBars(data.topics)
  return (
    <div className={`ruled lg:grid-cols-2 ${fill}`}>
      <section className="min-w-0">
        <SectionTitle aside={`${topics.filter((t) => t.solved >= t.target).length} of ${topics.length} at target`}>
          Solved vs target
        </SectionTitle>
        <div className="px-4 py-3 md:px-5">
          <p className="mb-2 text-sm text-muted">Grouped by contest weight, furthest from target first.</p>
          <TopicBars topics={topics} />
        </div>
      </section>
      <SolvedOverTime data={data} />
    </div>
  )
}

function SolvedOverTime({ data }: { data: ProgressData }) {
  const series = data.solved_over_time
  const [picked, setPicked] = useState<string | undefined>()
  const id = picked ?? defaultSeriesTopic(series, data.topics)
  const options = [...data.topics].sort((a, b) => a.name.localeCompare(b.name))
  const topic = data.topics.find((t) => t.id === id)
  const enough = series.length >= 2 && topic

  return (
    <section className="min-w-0">
      <SectionTitle>Solved over time</SectionTitle>
      <div className="px-4 py-3 md:px-5">
        {enough ? (
          <>
            <select
              aria-label="Topic"
              value={id}
              onChange={(e) => setPicked(e.target.value)}
              className={`${selectClass} mb-3 w-60 max-w-full min-w-0`}
            >
              {options.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <SolvedLine key={topic.id} points={topicSeries(series, topic.id)} topicName={topic.name} />
          </>
        ) : (
          <p className="text-sm text-muted">
            History builds up with each daily sync. Check back in a couple of days to see a line here.
          </p>
        )}
      </div>
    </section>
  )
}

/** The syllabus: every quant topic in order, with how far along it is. */
function QuantTracks({ data, roadmap }: { data: ProgressData; roadmap: Roadmap }) {
  const tracks = roadmap.tracks.filter((t) => t.id !== 'coding')
  return (
    <div className={`ruled md:grid-cols-2 ${fill}`}>
      {tracks.map((track) => {
        const row = data.syllabus.find((r) => r.track === track.id)
        return (
          <section key={track.id} className="min-w-0">
            <SectionTitle aside={row?.total ? `${row.done} of ${row.total} done` : undefined}>
              <span className="flex items-center gap-2">
                <TrackDot color={TRACKS[track.id].color} />
                {TRACKS[track.id].short}
              </span>
            </SectionTitle>
            <ol className="divide-y divide-line">
              {track.topics.map((t) => {
                const { done, total } = topicProgress(t)
                const finished = t.status === 'done' || t.done
                return (
                  <li key={t.id}>
                    <Link
                      to={`/roadmap?track=${track.id}&topic=${t.id}`}
                      className="flex min-h-10 items-baseline justify-between gap-3 px-4 py-2 text-sm hover:bg-sunken md:px-5"
                    >
                      <span className={`min-w-0 ${t.locked ? 'text-muted' : ''}`}>{t.name}</span>
                      <span className="shrink-0 text-muted tabular-nums">
                        {finished ? 'Done' : t.locked ? 'Locked' : total ? `${done} of ${total}` : 'Weekly'}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </div>
  )
}
