import type { Progress } from '../api/types'

export type TopicBar = Progress['topics'][number]

/** Most contest weight first; within a weight, the topic furthest below its target first. */
export function sortTopicBars(topics: TopicBar[]): TopicBar[] {
  const shortfall = (t: TopicBar) => (t.target > 0 ? Math.max(0, t.target - t.solved) / t.target : 0)
  return [...topics].sort(
    (a, b) => b.importance - a.importance || shortfall(b) - shortfall(a) || a.name.localeCompare(b.name),
  )
}

type Series = Progress['solved_over_time']

/** The topic with the most solved on the latest day; ties go to the first topic listed. */
export function defaultSeriesTopic(series: Series, topics: TopicBar[]): string | undefined {
  const last = series.at(-1)?.topics ?? {}
  let best: TopicBar | undefined
  for (const t of topics) if (!best || (last[t.id] ?? 0) > (last[best.id] ?? 0)) best = t
  return best?.id
}

export const topicSeries = (series: Series, id: string) =>
  series.map((s) => ({ date: s.date, value: s.topics[id] ?? 0 }))

/** "Graphs (BFS/DFS)" as "Graphs": the bracketed detail is too long for a small label. */
export const shortTopicName = (name: string) => name.replace(/\s*\(.*\)$/, '')
