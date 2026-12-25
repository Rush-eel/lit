import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useJourney } from '../api/hooks'
import type { Journey, JourneyWeek } from '../api/types'
import { formatDate, formatMinutes, weekStart } from '../lib/dates'
import { duneHeight, MAP_HEIGHT, pathHeight, plural, STRETCH, weeksAhead, weekShare } from '../lib/journey'
import { shortTopicName } from '../lib/progress'
import { Palm, Traveller } from './Dunes'
import { ErrorNote, Loading } from './ui'

const day = (d: string) => formatDate(d, { month: 'short', day: 'numeric' })
const PALMS_SHOWN = 2

/** Every week walked so far, side by side. Dunes are study time; an oasis is a finished topic. */
export function JourneyMap({ today }: { today: string }) {
  const journey = useJourney()
  if (journey.isError)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote error={journey.error} retry={() => journey.refetch()} />
      </div>
    )
  if (!journey.data) return <Loading />
  return <Walk journey={journey.data} today={today} />
}

function Walk({ journey: { weeks, contest_date: contest }, today }: { journey: Journey; today: string }) {
  const scroller = useRef<HTMLDivElement>(null)
  const ahead = weeksAhead(today, contest)
  const width = (weeks.length + ahead.length) * STRETCH
  const now = weeks.length - 1
  const current = weeks[now]
  const at = now * STRETCH + 24 + (STRETCH - 48) * (current ? weekShare(current) : 0)

  // Open on the traveller, with the way they came to the left.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = at - el.clientWidth * 0.55
  }, [at])

  const total = (key: 'done' | 'problems') => weeks.reduce((n, w) => n + w[key], 0)
  const topics = weeks.reduce((n, w) => n + w.topics.length, 0)
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3 border-b border-line bg-surface px-4 py-2.5 md:px-6">
        <h2 className="text-2xl">{plural(weeks.length, 'week')} on the road</h2>
        <p className="text-sm text-muted">
          {[
            total('done') > 0 && `${formatMinutes(total('done'))} of study`,
            total('problems') > 0 && plural(total('problems'), 'new problem'),
            topics > 0 && plural(topics, 'finished topic'),
          ].filter(Boolean).join(', ') || 'Your first tasks will leave footprints here.'}
        </p>
      </div>
      <div
        ref={scroller}
        role="region"
        aria-label="Journey map"
        tabIndex={0}
        className="overflow-x-auto border-b border-line focus-visible:outline-offset-[-2px]"
        style={{ background: 'var(--sky)' }}
      >
        <div className="relative" style={{ width, minWidth: '100%', height: MAP_HEIGHT }}>
          <Land weeks={weeks} width={width} at={at} />
          <ol aria-label="Weeks" className="absolute inset-y-0 left-0 flex">
            {weeks.map((w, i) => (
              <li key={w.week_start} style={{ width: STRETCH }} className="relative">
                <Stretch week={w} index={i} current={i === now} />
              </li>
            ))}
          </ol>
          <Traveller
            className="pointer-events-none absolute h-10 w-auto -translate-x-1/2"
            style={{ left: at, bottom: pathHeight(at) - 3 }}
          />
          {contest && contest >= today && (
            <Flag x={contestX(contest, weeks.length, ahead)} text={`Contest, ${day(contest)}`} />
          )}
        </div>
      </div>
      <p className="px-4 py-3 text-sm text-muted md:px-6">
        {topics
          ? 'Taller dunes are weeks with more study. Each oasis is a topic you finished. Open a week to see its recap.'
          : 'Taller dunes are weeks with more study. Finish a topic and an oasis appears here. Open a week to see its recap.'}
      </p>
    </>
  )
}

/** Where the contest flag stands: in its week, or at the far edge if that is off the map. */
function contestX(contest: string, walked: number, ahead: string[]) {
  const i = ahead.indexOf(weekStart(contest))
  const weeksIn = i >= 0 ? walked + i : contest < (ahead[0] ?? '') ? walked - 1 : walked + ahead.length - 1
  return weeksIn * STRETCH + STRETCH * 0.8
}

function Land({ weeks, width, at }: { weeks: JourneyWeek[]; width: number; at: number }) {
  const y = (x: number) => MAP_HEIGHT - pathHeight(x)
  const xs = Array.from({ length: Math.ceil(width / 8) + 1 }, (_, i) => Math.min(width, i * 8))
  const line = xs.map((x, i) => `${i ? 'L' : 'M'}${x} ${y(x).toFixed(1)}`).join('')
  const steps = Array.from({ length: Math.max(0, Math.floor((at - 18) / 14)) }, (_, i) => 10 + i * 14)
  const base = MAP_HEIGHT - 60
  return (
    <svg aria-hidden width={width} height={MAP_HEIGHT} className="absolute inset-0">
      {weeks.map((w, i) => {
        const h = duneHeight(w.done)
        if (!h) return null
        const left = i * STRETCH - 44
        const peak = left + 170
        const right = left + STRETCH + 88
        const top = MAP_HEIGHT - 95 - h
        return (
          <g key={w.week_start}>
            <path d={`M${left} ${base}C${left + 70} ${base - 8} ${peak - 50} ${top + 30} ${peak} ${top}C${peak + 36} ${top + 46} ${right - 60} ${base - 6} ${right} ${base}Z`} fill={i % 2 ? 'var(--dune-1)' : 'var(--dune-3)'} />
            <path d={`M${peak} ${top}C${peak + 36} ${top + 46} ${right - 60} ${base - 6} ${right} ${base}H${peak - 14}C${peak + 24} ${base - h * 0.35} ${peak - 22} ${top + h * 0.45} ${peak} ${top}Z`} fill={i % 2 ? 'var(--dune-2)' : 'var(--dune-4)'} />
          </g>
        )
      })}
      <path d={`${line}V${MAP_HEIGHT}H0Z`} fill="var(--dune-5)" />
      {steps.map((x) => (
        <rect key={x} x={x} y={y(x) + 6} width="6" height="3" rx="1.5" fill="var(--figure)" opacity="0.45" />
      ))}
    </svg>
  )
}

function Stretch({ week: w, index, current }: { week: JourneyWeek; index: number; current: boolean }) {
  const quiet = !w.tasks_done && !w.problems
  const facts = quiet
    ? current ? 'Just setting out' : 'A quiet week'
    : [w.tasks_done && plural(w.tasks_done, 'task'), w.done && formatMinutes(w.done)].filter(Boolean).join(', ') ||
      plural(w.problems, 'problem')
  const more = w.topics.length - PALMS_SHOWN
  return (
    <Link
      to={`/recap/${w.week_start}`}
      className="group absolute inset-0 focus-visible:outline-offset-[-3px]"
      aria-label={`${current ? 'This week' : `Week of ${day(w.week_start)}`}: ${facts}${w.topics.length ? `. Finished ${w.topics.map((t) => t.name).join(', ')}` : ''}`}
    >
      {w.topics.slice(0, PALMS_SHOWN).map((t, i) => {
        const left = 46 + i * 98
        const bottom = pathHeight(index * STRETCH + left)
        return (
          <span key={t.id} aria-hidden className="absolute flex w-24 -translate-x-1/2 flex-col items-center" style={{ left, bottom: bottom - 9 }}>
            <span className="mb-1 line-clamp-2 rounded-md bg-surface/90 px-1.5 py-0.5 text-center text-xs leading-tight font-medium">
              {shortTopicName(t.name)}
              {i === PALMS_SHOWN - 1 && more > 0 && ` +${more}`}
            </span>
            <Palm className="h-14 w-auto" />
            <span className="-mt-1.5 h-2.5 w-14 rounded-[50%]" style={{ background: 'var(--water)' }} />
          </span>
        )
      })}
      <span aria-hidden className="absolute inset-x-0 bottom-3 px-4 text-on-dune">
        <span className="block font-serif text-lg leading-tight group-hover:underline">
          {current ? 'This week' : day(w.week_start)}
        </span>
        <span className="block text-xs">{facts}</span>
      </span>
    </Link>
  )
}

function Flag({ x, text }: { x: number; text: string }) {
  return (
    <div className="pointer-events-none absolute -translate-x-1/2 text-center" style={{ left: x, bottom: pathHeight(x) - 2 }}>
      <span className="block rounded-md bg-surface/90 px-1.5 py-0.5 text-xs font-medium whitespace-nowrap">{text}</span>
      <svg aria-hidden viewBox="0 0 30 50" className="mx-auto mt-1 h-14 w-auto">
        <path d="M6 2V50" stroke="var(--figure)" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M7 3C14 0 20 8 28 4V20C20 24 14 16 7 19Z" fill="var(--sand)" />
      </svg>
    </div>
  )
}
