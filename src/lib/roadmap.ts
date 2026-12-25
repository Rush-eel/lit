import type { RoadmapTopic, TopicStatus } from '../api/types'

export const STATUS_LABELS: Record<TopicStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  done: 'Done',
}

/** Coding topics count solved problems against the target; others count non-repeating resources. */
export function topicProgress(t: RoadmapTopic): { done: number; total: number } {
  if (t.target !== undefined) return { done: t.solved ?? 0, total: t.target }
  const once = t.resources.filter((r) => !r.repeat)
  return { done: once.filter((r) => r.done).length, total: once.length }
}

/** The topic a track opens on: the first one in progress, else the first unlocked one not done yet. */
export function defaultOpenTopic(topics: RoadmapTopic[]): string | undefined {
  return (
    topics.find((t) => t.status === 'in_progress')?.id ??
    topics.find((t) => !t.locked && t.status !== 'done' && !t.done)?.id
  )
}

const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with'])
const ROMAN = /^(i|ii|iii|iv|v|vi)$/

/** "two-sum-ii-input-array-is-sorted" as "Two Sum II Input Array Is Sorted". */
export function prettySlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w, i) => {
      if (ROMAN.test(w)) return w.toUpperCase()
      if (i > 0 && SMALL.has(w)) return w
      return w.charAt(0).toUpperCase() + w.slice(1)
    })
    .join(' ')
}

export const problemUrl = (slug: string) => `https://leetcode.com/problems/${slug}/`

export function hours(h: number): string {
  return `${Number.isInteger(h) ? h : h.toFixed(1)}h`
}

export const isDone = (t: RoadmapTopic) => t.status === 'done' || t.done
