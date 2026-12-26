import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'

export type Section = 'math' | 'rw'
export type Why = 'concept' | 'careless' | 'misread' | 'time'
export type Result = 'right' | 'missed'

export interface SatTask {
  id: string
  date: string
  section: Section | 'both'
  title: string
  minutes: number
  url: string | null
  /** A Bedrock group, "missed" or "mistakes": the page here where it's done. */
  page: string | null
  note: string | null
  done: boolean
}
export interface SatProblem {
  id: string
  name: string
  level: 'Easy' | 'Medium' | 'Hard'
  url: string
  result: Result | null
}
export interface SatGroup {
  id: string
  name: string
  problems: SatProblem[]
}
export interface SatScore {
  name: string
  rw: number
  math: number
}
export type SatTest = SatScore & { id: number; date: string }
export interface MistakeBody {
  section: Section
  skill: string
  why: Why
  source: string
  note: string
}
/** `due` is empty once it has been redone enough times to count as fixed. */
export type Mistake = MistakeBody & { id: number; date: string; step: number; due: string | null }

export interface Sat {
  today: string
  test_date: string
  register_by: string
  goal: { rw: number; math: number }
  skills: Record<Section, string[]>
  weeks: { start: string; focus: string }[]
  tasks: SatTask[]
  groups: SatGroup[]
  resources: { title: string; by: string; section: Section | 'both'; url: string; minutes: number | null }[]
  tests: SatTest[]
  mistakes: Mistake[]
}

const KEY = ['sat']

export const useSat = () => useQuery({ queryKey: KEY, queryFn: () => api<Sat>('/sat') })

/** Shows a tick at once and takes it back if saving fails. The layout shows failed "task-edit"s. */
function useTick<V>(send: (v: V) => Promise<unknown>, edit: (sat: Sat, v: V) => Sat) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ['task-edit'],
    scope: { id: 'sat-tick' }, // one at a time, so quick taps are saved in order
    mutationFn: send,
    onMutate: async (v: V) => {
      await qc.cancelQueries({ queryKey: KEY })
      const before = qc.getQueryData<Sat>(KEY)
      if (before) qc.setQueryData(KEY, edit(before, v))
      return before
    },
    onError: (_e, _v, before) => qc.setQueryData(KEY, before),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}

export const useTickTask = () =>
  useTick(
    ({ id, done }: { id: string; done: boolean }) => api(`/sat/tasks/${id}`, done ? 'PUT' : 'DELETE'),
    (sat, { id, done }) => ({ ...sat, tasks: sat.tasks.map((t) => (t.id === id ? { ...t, done } : t)) }),
  )

export const useMarkProblem = () =>
  useTick(
    ({ id, result }: { id: string; result: Result | null }) =>
      result ? api(`/sat/problems/${id}`, 'PUT', { result }) : api(`/sat/problems/${id}`, 'DELETE'),
    (sat, { id, result }) => ({
      ...sat,
      groups: sat.groups.map((g) => ({ ...g, problems: g.problems.map((p) => (p.id === id ? { ...p, result } : p)) })),
    }),
  )

function useSave<V>(send: (v: V) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: send, onSettled: () => qc.invalidateQueries({ queryKey: KEY }) })
}

export const useAddTest = () => useSave((t: Omit<SatTest, 'id'>) => api('/sat/tests', 'POST', t))
export const useRemoveTest = () => useSave((id: number) => api(`/sat/tests/${id}`, 'DELETE'))
export const useSaveMistake = () =>
  useSave(({ id, ...body }: MistakeBody & { id?: number }) =>
    id === undefined ? api('/sat/mistakes', 'POST', body) : api(`/sat/mistakes/${id}`, 'PUT', body),
  )
export const useRedoMistake = () =>
  useSave(({ id, right }: { id: number; right: boolean }) => api(`/sat/mistakes/${id}/redo`, 'POST', { right }))
export const useRemoveMistake = () => useSave((id: number) => api(`/sat/mistakes/${id}`, 'DELETE'))
