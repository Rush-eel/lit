import { useMutation, useMutationState, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { weekStart } from '../lib/dates'
import { api, ApiError } from './client'
import type {
  EntryBody, Journal, Journey, NewTask, Pick, Plan, ProblemRef, Progress, Recap, Roadmap, Settings, ShortDay, SyncRun, Task, TaskPatch, Today, TopicStatus,
} from './types'

/** Every query whose data carries a `tasks` array (or is one), so task edits can patch them all. */
const TASK_KEYS = ['today', 'plan', 'tasks'] as const

const enc = encodeURIComponent

export const useSession = () =>
  useQuery({ queryKey: ['session'], queryFn: () => api<{ authenticated: boolean }>('/session'), staleTime: Infinity })

export const useSettings = () =>
  useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings') })

/**
 * Today, with its tasks. The plan for the week is created on first read, so once a
 * LeetCode username is set we fetch the plan and take today's tasks from it.
 */
export const useToday = (planReady: boolean) =>
  useQuery({
    queryKey: ['today', planReady],
    queryFn: async ({ client, signal }) => {
      const today = await api<Today>('/today')
      if (!planReady) return today
      const monday = weekStart(today.date)
      const plan = await api<Plan>(`/plans/${monday}`)
      // A task edit cancels this fetch; its older plan must not overwrite the edited one.
      if (!signal.aborted) client.setQueryData(['plan', monday], plan)
      return { ...today, tasks: plan.tasks.filter((t) => t.date === today.date) }
    },
  })

/** `null` when a past week never had a plan. */
export const usePlan = (monday: string | undefined) =>
  useQuery({
    queryKey: ['plan', monday],
    enabled: !!monday,
    queryFn: () =>
      api<Plan>(`/plans/${monday}`).catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 404) return null
        throw e
      }),
  })

export const useTasks = (from: string, to: string, enabled = true) =>
  useQuery({
    queryKey: ['tasks', from, to],
    enabled,
    queryFn: () => api<Task[]>(`/tasks?from=${from}&to=${to}`),
  })

export const useNext = (enabled: boolean) =>
  useQuery({ queryKey: ['next'], enabled, queryFn: () => api<{ picks: Pick[] }>('/next').then((r) => r.picks) })

export const useProgress = () => useQuery({ queryKey: ['progress'], queryFn: () => api<Progress>('/progress') })
export const useRoadmap = () => useQuery({ queryKey: ['roadmap'], queryFn: () => api<Roadmap>('/roadmap') })

export const useJourney = () => useQuery({ queryKey: ['journey'], queryFn: () => api<Journey>('/journey') })
export const useRecap = (monday: string | undefined) =>
  useQuery({ queryKey: ['recap', monday], enabled: !!monday, queryFn: () => api<Recap>(`/recap/${monday}`) })

export const useJournal = () => useQuery({ queryKey: ['journal'], queryFn: () => api<Journal>('/journal') })
export const useFindProblems = (q: string) =>
  useQuery({
    queryKey: ['problems', q],
    enabled: !!q,
    staleTime: Infinity,
    queryFn: () => api<ProblemRef[]>(`/problems?q=${enc(q)}`),
  })

/** Refetch everything but the login state. */
const refreshAll = (qc: QueryClient) => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' })

type TaskHolder = Task[] | { tasks: Task[] } | null | undefined

function editTasks(data: TaskHolder, edit: (tasks: Task[]) => Task[]): TaskHolder {
  if (!data) return data
  return Array.isArray(data) ? edit(data) : { ...data, tasks: edit(data.tasks) }
}

/** Optimistically edits cached tasks everywhere; rolls back if the request fails. */
function useTaskMutation<V>(send: (v: V) => Promise<unknown>, edit: (tasks: Task[], v: V) => Task[]) {
  const qc = useQueryClient()
  const predicate = (q: { queryKey: readonly unknown[] }) => (TASK_KEYS as readonly unknown[]).includes(q.queryKey[0])
  return useMutation({
    mutationKey: ['task-edit'],
    mutationFn: send,
    onMutate: async (v: V) => {
      await qc.cancelQueries({ predicate })
      const before = qc.getQueriesData<TaskHolder>({ predicate })
      qc.setQueriesData<TaskHolder>({ predicate }, (data) => editTasks(data, (ts) => edit(ts, v)))
      return before
    },
    onError: (_e, _v, before) => before?.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => refreshAll(qc),
  })
}

/** The error of the latest task edit, if it failed (its change has been rolled back). */
export function useTaskEditError(): Error | null {
  const edits = useMutationState({
    filters: { mutationKey: ['task-edit'] },
    select: (m) => (m.state.status === 'error' ? m.state.error : null),
  })
  return edits.at(-1) ?? null
}

export const useUpdateTask = () =>
  useTaskMutation(
    ({ id, ...patch }: TaskPatch & { id: number }) => api<Task>(`/tasks/${id}`, 'PATCH', patch),
    (tasks, { id, ...patch }) => tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  )

export const useDeleteTask = () =>
  useTaskMutation(
    (id: number) => api<void>(`/tasks/${id}`, 'DELETE'),
    (tasks, id) => tasks.filter((t) => t.id !== id),
  )

/** A mutation that refetches all data afterwards. */
function useAction<V = void, R = unknown>(send: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: send, onSettled: () => refreshAll(qc) })
}

export const useCreateTask = () => useAction((t: NewTask) => api<Task>('/tasks', 'POST', t))
export const useRegenerate = () => useAction((monday: string) => api<Plan>(`/plans/${monday}/regenerate`, 'POST'))
export const useShortDay = () => useAction(() => api<ShortDay>('/today/short', 'POST'))
export const useUndoShortDay = () => useAction((day: ShortDay) => api<void>('/today/short/undo', 'POST', day))
/** Resolves even when LeetCode failed: check `status` and `error` on the result. */
export const useSync = () => useAction(() => api<SyncRun>('/sync', 'POST'))
export const useSaveSettings = () => useAction((s: Settings) => api<Settings>('/settings', 'PUT', s))
export const useRefreshCatalog = () => useAction(() => api<{ problems: number }>('/catalog/refresh', 'POST'))
export const useImportSolves = () =>
  useAction((lines: string[]) => api<{ imported: string[]; unknown: string[] }>('/solves/import', 'POST', { lines }))
export const useWriteEntry = () =>
  useAction(({ slug, ...body }: EntryBody & { slug: string }) => api<{ id: number }>(`/journal/${enc(slug)}`, 'POST', body))
export const useEditEntry = () =>
  useAction(({ id, ...body }: EntryBody & { id: number }) => api<{ id: number }>(`/journal/entries/${id}`, 'PUT', body))
export const useEraseEntry = () => useAction((id: number) => api<void>(`/journal/entries/${id}`, 'DELETE'))
export const useTopicProgress = () =>
  useAction(({ id, ...body }: { id: string; status: TopicStatus; confidence: number | null }) =>
    api(`/topics/${enc(id)}/progress`, 'PUT', body),
  )
export const useResourceDone = () =>
  useAction(({ id, done }: { id: string; done: boolean }) =>
    api(`/resources/${enc(id)}/done`, done ? 'PUT' : 'DELETE'),
  )

export function useLogin() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (password: string) => api('/login', 'POST', { password }),
    onSuccess: () => qc.setQueryData(['session'], { authenticated: true }),
  })
}

export function useLogout() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api('/logout', 'POST'),
    onSuccess: () => {
      qc.clear()
      qc.setQueryData(['session'], { authenticated: false })
    },
  })
}
