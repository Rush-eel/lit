export type TrackId = 'coding' | 'probability' | 'stats_linalg_ml' | 'brainteasers' | 'mental_math'
export type Phase = 'phase1' | 'contest_final' | 'phase2'
export type TaskStatus = 'todo' | 'done' | 'skipped'
export type TaskKind = 'lc_problem' | 'reading' | 'practice' | 'custom'
export type TopicStatus = 'not_started' | 'in_progress' | 'done'
export type Difficulty = 'Easy' | 'Medium' | 'Hard'

/** All dates are YYYY-MM-DD; all datetimes are naive UTC ISO strings (no trailing Z). */
export interface Task {
  id: number
  plan_id: number | null
  date: string
  title: string
  kind: TaskKind
  ref: string | null
  track: TrackId | null
  est_minutes: number
  status: TaskStatus
  completed_at: string | null
  sort_order: number
  url: string | null
}

export interface SyncRun {
  id: number
  started_at: string
  finished_at: string | null
  status: 'running' | 'ok' | 'error'
  error: string | null
  stats: Record<string, unknown>
}

export interface Today {
  date: string
  phase: Phase
  days_until_contest: number | null
  streak: number
  tasks: Task[]
  last_sync: SyncRun | null
}

export interface Focus {
  track: TrackId
  topic_id: string
  reason: string
}

export interface Plan {
  id: number
  week_start: string
  phase: Phase
  hours_budget: number
  focus: Focus[]
  generated_at: string
  tasks: Task[]
}

export interface Pick {
  slug: string
  title: string
  difficulty: Difficulty
  topic_id: string
  reason: string
  url: string
}

export interface Settings {
  leetcode_username: string | null
  contest_date: string | null
  phase2_start_date: string | null
  weekly_hours: number
  study_days: number[]
  timezone: string
}

export interface Progress {
  solved: Record<'All' | Difficulty, number>
  topics: { id: string; name: string; solved: number; target: number; importance: number; unlocked: boolean }[]
  solved_over_time: { date: string; topics: Record<string, number> }[]
  activity: { date: string; submissions: number }[]
  syllabus: { track: TrackId; name: string; done: number; total: number }[]
  weekly_minutes: { week_start: string; planned: number; done: number; budget: number | null }[]
}

export interface Resource {
  id: string
  type: 'book' | 'video' | 'site' | 'lc_list' | 'practice'
  title: string
  ref: string
  url: string | null
  est_minutes: number
  repeat: boolean
  done: boolean
}

export interface RoadmapTopic {
  id: string
  name: string
  order: number
  est_hours: number
  status: TopicStatus
  confidence: number | null
  done: boolean
  locked: boolean
  missing_prereqs: string[]
  resources: Resource[]
  /** Coding topics only. `problems` are LeetCode slugs. */
  solved?: number
  target?: number
  importance?: number
  problems?: string[]
}

export interface Roadmap {
  tracks: { id: TrackId; name: string; color: string; topics: RoadmapTopic[] }[]
}

export interface TopicRef {
  id: string
  name: string
  track: TrackId
}

/** One stretch of the journey. `done` and `planned` are minutes. */
export interface JourneyWeek {
  week_start: string
  done: number
  planned: number
  tasks_done: number
  problems: number
  topics: TopicRef[]
}

/** Every week from the first plan to the current one. */
export interface Journey {
  weeks: JourneyWeek[]
  contest_date: string | null
}

export interface Recap {
  week_start: string
  over: boolean
  tasks_done: number
  tasks_planned: number
  done: number
  planned: number
  active_days: number
  problems: { slug: string; title: string; difficulty: Difficulty | null; url: string }[]
  /** The coding topic that gained the most problems. */
  grew: (TopicRef & { gain: number; solved: number; target: number }) | null
  finished: TopicRef[]
  next: { week_start: string; ready: boolean; past: boolean; minutes: number; focus: TopicRef[] }
}

/** What a five-minute day changed; send it back to undo. */
export interface ShortDay {
  task_id: number
  moved: { id: number; date: string; sort_order: number }[]
}

export type Outcome = 'solved' | 'hint' | 'stuck'

/** What you write down about one sitting with a problem. */
export interface EntryBody {
  date: string
  outcome: Outcome
  /** Submissions it took. */
  tries: number
  minutes: number | null
  struggle: string
  improve: string
  idea: string
}
export type Entry = EntryBody & { id: number }

export interface ProblemRef {
  slug: string
  title: string
  difficulty: Difficulty | null
  topic: string | null
  url: string
}
export type JournalProblem = ProblemRef & { next_review: string; attempts: Entry[] }

/** `problems` has the soonest review first, each with its newest entry first. */
export interface Journal {
  today: string
  problems: JournalProblem[]
  unwritten: (ProblemRef & { solved: string })[]
}

export type TaskPatch = Partial<Pick_<Task, 'status' | 'date' | 'title' | 'sort_order' | 'est_minutes'>>
export interface NewTask {
  title: string
  date: string
  est_minutes: number
  track: TrackId | null
}
type Pick_<T, K extends keyof T> = { [P in K]: T[P] }
