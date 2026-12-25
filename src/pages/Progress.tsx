import { useState } from 'react'
import { useProgress, useToday } from '../api/hooks'
import type { Progress as ProgressData } from '../api/types'
import { SolvedLine, Syllabus, TopicBars, WeeklyMinutes, YearHeatmap } from '../components/ProgressCharts'
import { ErrorNote, Loading, PageHeader, SectionTitle, selectClass } from '../components/ui'
import { defaultSeriesTopic, sortTopicBars, topicSeries } from '../lib/progress'

export function Progress() {
  const progress = useProgress()
  const today = useToday(false)
  if (progress.isError || today.isError)
    return (
      <ErrorNote
        error={progress.error ?? today.error}
        retry={() => {
          progress.refetch()
          today.refetch()
        }}
      />
    )
  if (!progress.data || !today.data) return <Loading />
  const p = progress.data
  const date = today.data.date
  const topics = sortTopicBars(p.topics)

  return (
    <>
      <PageHeader title="Progress" />
      <div className="space-y-10">
        <Solved solved={p.solved} />

        <section className="min-w-0">
          <SectionTitle>Activity</SectionTitle>
          <YearHeatmap activity={p.activity} today={date} />
        </section>

        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section className="min-w-0">
            <SectionTitle aside={`${topics.filter((t) => t.solved >= t.target).length} of ${topics.length} at target`}>
              Solved vs target
            </SectionTitle>
            <p className="mb-3 text-sm text-muted">Grouped by contest weight, furthest from target first.</p>
            <TopicBars topics={topics} />
          </section>

          <div className="min-w-0 space-y-10">
            <SolvedOverTime data={p} />
            <section>
              <SectionTitle>Syllabus</SectionTitle>
              <Syllabus rows={p.syllabus} />
            </section>
          </div>
        </div>

        <section className="min-w-0">
          <SectionTitle>Weekly minutes</SectionTitle>
          <WeeklyMinutes weeks={p.weekly_minutes} today={date} />
        </section>
      </div>
    </>
  )
}

function Solved({ solved }: { solved: ProgressData['solved'] }) {
  return (
    <section>
      <h2 className="sr-only">Solved</h2>
      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <div>
          <div className="text-5xl font-semibold tracking-tight">{solved.All.toLocaleString('en-US')}</div>
          <div className="mt-1 text-sm text-muted">problems solved</div>
        </div>
        <dl className="flex gap-8">
          {(['Easy', 'Medium', 'Hard'] as const).map((d) => (
            <div key={d} className="flex flex-col-reverse">
              <dt className="text-sm text-muted">{d}</dt>
              <dd className="text-2xl font-semibold tracking-tight">{solved[d].toLocaleString('en-US')}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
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
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="font-semibold">Solved over time</h2>
        {enough && (
          <select
            aria-label="Topic"
            value={id}
            onChange={(e) => setPicked(e.target.value)}
            className={`${selectClass} w-60 max-w-full min-w-0`}
          >
            {options.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {enough ? (
        <SolvedLine key={topic.id} points={topicSeries(series, topic.id)} topicName={topic.name} />
      ) : (
        <p className="text-sm text-muted">
          History builds up with each daily sync. Check back in a couple of days to see a line here.
        </p>
      )}
    </section>
  )
}
