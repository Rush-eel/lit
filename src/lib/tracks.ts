import type { Phase, TrackId } from '../api/types'

export const TRACKS: Record<TrackId, { name: string; short: string; color: string }> = {
  coding: { name: 'Coding', short: 'Coding', color: 'var(--t-coding)' },
  probability: { name: 'Probability', short: 'Probability', color: 'var(--t-probability)' },
  stats_linalg_ml: { name: 'Stats, Linear Algebra & ML', short: 'Stats & ML', color: 'var(--t-stats)' },
  brainteasers: { name: 'Brainteasers', short: 'Brainteasers', color: 'var(--t-brain)' },
  mental_math: { name: 'Mental Math', short: 'Mental math', color: 'var(--t-math)' },
}
export const TRACK_IDS = Object.keys(TRACKS) as TrackId[]

export const trackColor = (track: TrackId | null) => (track ? TRACKS[track].color : 'var(--muted)')
export const trackName = (track: TrackId | null) => (track ? TRACKS[track].short : 'Personal')

export const PHASES: Record<Phase, string> = {
  phase1: 'Contest prep',
  contest_final: 'Final stretch',
  phase2: 'Quant research prep',
}
