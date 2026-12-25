import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import type { Plan } from '../api/types'
import { formatDate } from '../lib/dates'
import { Button } from './ui'

/**
 * Plans a week that has no plan yet. Reading a week's plan creates it, so this is the only
 * place a future week gets planned: never just by looking at it.
 */
export function PlanWeekButton({
  monday,
  label = 'Plan this week',
  className = '',
}: {
  monday: string
  label?: string
  className?: string
}) {
  const qc = useQueryClient()
  const plan = useMutation({
    mutationFn: () => api<Plan>(`/plans/${monday}`),
    onSuccess: (data) => qc.setQueryData(['plan', monday], data),
    onSettled: () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' && q.queryKey[0] !== 'plan' }),
  })
  return (
    <span className={`inline-flex flex-wrap items-center gap-2 ${className}`}>
      <Button
        className="max-sm:min-h-10"
        aria-label={`${label}, ${formatDate(monday, { month: 'long', day: 'numeric' })}`}
        onClick={() => plan.mutate()}
        disabled={plan.isPending}
      >
        {plan.isPending ? 'Planning…' : label}
      </Button>
      {plan.isError && (
        <span role="alert" className="text-sm text-danger">
          {plan.error.message}
        </span>
      )}
    </span>
  )
}
