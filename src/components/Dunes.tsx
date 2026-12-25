import type { CSSProperties, ReactNode } from 'react'

/** The walking path across the front dune: height (0 to 100, from the bottom) at x (0 to 100). */
const ridge = (x: number) => 18 + 8 * Math.sin(x / 13 + 0.4) + 4 * Math.sin(x / 6.5 + 2)
const RIDGE = Array.from({ length: 101 }, (_, x) => `${x === 0 ? 'M' : 'L'}${x} ${(100 - ridge(x)).toFixed(2)}`).join('')
const START = 5
const END = 91

type Mark = { className?: string; style?: CSSProperties }

export function Palm(props: Mark) {
  return (
    <svg aria-hidden viewBox="0 0 40 60" fill="none" stroke="var(--figure)" strokeLinecap="round" {...props}>
      <path d="M22 59C24 44 23 32 19 19" strokeWidth="3" />
      <path d="M19 19C13 10 6 11 2 18M19 19C15 6 8 3 3 5M19 19C22 6 29 4 34 7M19 19C27 11 35 14 38 22M19 19C15 17 9 22 9 29M19 19C25 18 29 24 29 31" strokeWidth="2.6" />
    </svg>
  )
}

export function Flag(props: Mark) {
  return (
    <svg aria-hidden viewBox="0 0 30 50" {...props}>
      <path d="M6 2V50" stroke="var(--figure)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M7 3C14 0 20 8 28 4V20C20 24 14 16 7 19Z" fill="var(--sand)" />
    </svg>
  )
}

export function Traveller(props: Mark) {
  return (
    <svg aria-hidden viewBox="0 0 20 34" fill="var(--figure)" {...props}>
      <circle cx="10" cy="5" r="4" />
      <path d="M10 8C14 9 15 20 17 33H3C5 22 5 10 10 8Z" />
      <path d="M17 12V33" stroke="var(--figure)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

const clamp = (n: number) => Math.min(1, Math.max(0, n))

/**
 * The desert behind Today. The sun climbs with `day` (share of today's work done) and the
 * traveller walks to the oasis with `week` (share of this week's work done). Both are 0 to 1.
 */
export function DuneScene({ day, week, children }: { day: number; week: number; children: ReactNode }) {
  const d = clamp(day)
  const x = START + (END - START) * clamp(week)
  const steps = Array.from({ length: Math.max(0, Math.floor((x - START) / 1.8)) }, (_, i) => START + i * 1.8)
  return (
    <div className="relative isolate overflow-hidden border-b border-line" style={{ background: 'var(--sky)' }}>
      <div aria-hidden className="absolute inset-0 -z-10">
        <div className="stars absolute inset-0" />
        <span
          className="absolute right-[17%] size-12 rounded-full transition-[bottom] duration-1000 ease-out md:right-[27%] md:size-20"
          style={{ bottom: `${40 + d * 34}%`, background: 'var(--sun)' }}
        />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <path d="M0 62C10 58 18 48 27 45C36 50 45 60 58 60C70 60 76 47 84 43C90 47 96 53 100 55V100H0Z" fill="var(--dune-1)" />
          <path d="M27 45C36 50 45 60 58 60C46 64 36 66 24 72C31 62 24 54 27 45Z" fill="var(--dune-2)" />
          <path d="M84 43C90 47 96 53 100 55V74C94 70 88 68 80 70C88 60 80 52 84 43Z" fill="var(--dune-2)" />
          <path d="M0 74C14 74 30 72 45 58C56 66 74 76 100 70V100H0Z" fill="var(--dune-3)" />
          <path d="M45 58C56 66 74 76 100 70V100H34C54 86 40 72 45 58Z" fill="var(--dune-4)" />
          <path d={`${RIDGE}V100H0Z`} fill="var(--dune-5)" />
        </svg>
        {steps.map((s) => (
          <span
            key={s}
            className="absolute h-[3px] w-1.5 rounded-full opacity-45"
            style={{ left: `${s}%`, bottom: `calc(${ridge(s)}% - 9px)`, background: 'var(--figure)' }}
          />
        ))}
        <Palm
          className="absolute h-14 w-auto md:h-20"
          style={{ right: `${100 - END - 5}%`, bottom: `calc(${ridge(END + 2)}% - 5px)` }}
        />
        <Traveller
          // On a phone the palm is close, so the traveller stops just short of it.
          className={`absolute h-8 w-auto -translate-x-1/2 transition-[left,bottom] duration-1000 ease-out md:h-10 ${x > END - 6 ? 'max-md:-ml-6' : ''}`}
          style={{ left: `${x}%`, bottom: `calc(${ridge(x)}% - 4px)` }}
        />
      </div>
      {children}
    </div>
  )
}

const DUNE = 'M0 60C22 58 40 34 56 2C66 26 80 56 100 60Z'
const SHADE = 'M56 2C66 26 80 56 100 60H48C62 44 50 22 56 2Z'

/** One topic's dune: the outline is its target, the sand is how much of it is solved. */
export function TopicDune({ value, locked = false }: { value: number; locked?: boolean }) {
  const v = clamp(value)
  return (
    <svg aria-hidden viewBox="0 0 100 62" preserveAspectRatio="none" className={`h-14 w-full ${locked ? 'opacity-50' : ''}`}>
      <path d={DUNE} fill="var(--dune-1)" stroke="var(--dune-4)" strokeWidth="1" strokeDasharray={locked ? '3 3' : undefined} vectorEffect="non-scaling-stroke" />
      {v > 0 && (
        <g transform={`translate(${50 * (1 - Math.sqrt(v))} ${60 * (1 - Math.sqrt(v))}) scale(${Math.sqrt(v)})`}>
          <path d={DUNE} fill="var(--sand)" />
          <path d={SHADE} fill="var(--sand-shade)" />
        </g>
      )}
    </svg>
  )
}
