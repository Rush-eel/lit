import { CircleCheck, CircleX, Lightbulb } from 'lucide-react'
import type { Outcome } from '../api/types'
import { outcomePast } from '../lib/journal'

const ICONS = { solved: CircleCheck, hint: Lightbulb, stuck: CircleX }
const COLORS = { solved: 'text-good', hint: 'text-accent', stuck: 'text-danger' }

export function OutcomeIcon({ outcome, className = 'size-4' }: { outcome: Outcome; className?: string }) {
  const Icon = ICONS[outcome]
  return <Icon aria-hidden className={`shrink-0 ${COLORS[outcome]} ${className}`} />
}

/** How it went, as an icon with words. */
export function OutcomeLabel({ outcome }: { outcome: Outcome }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <OutcomeIcon outcome={outcome} />
      {outcomePast(outcome)}
    </span>
  )
}
