import { Lock } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import type { Progress, TrackId } from '../api/types'
import { buildHeatmap, heatLevel, niceTicks } from '../lib/charts'
import { addDays, formatDate, formatMinutes, weekStart } from '../lib/dates'
import { shortTopicName, type TopicBar } from '../lib/progress'
import { TRACKS } from '../lib/tracks'
import { ChartTip, DataTable, LegendSwatch, Meter, useWidth } from './charts'
import { TopicDune } from './Dunes'
import { TrackDot } from './ui'

const CODING = TRACKS.coding.color
const short = (date: string) => formatDate(date, { month: 'short', day: 'numeric' })
const long = (date: string) => formatDate(date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`

/* ---------- Solved vs target ---------- */

export function TopicBars({ topics }: { topics: TopicBar[] }) {
  return (
    <ul>
      {topics.map((t, i) => (
        <li key={t.id}>
          {topics[i - 1]?.importance !== t.importance && (
            <div className={`text-xs text-muted ${i ? 'mt-4' : ''} mb-1`}>Contest weight {t.importance}</div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_3.5rem]">
            <span className={`flex min-w-0 items-center gap-1.5 ${t.unlocked ? '' : 'text-muted'}`} title={t.name}>
              <span className="truncate">{t.name}</span>
              {!t.unlocked && (
                <>
                  <Lock aria-hidden className="size-3 shrink-0" />
                  <span className="sr-only">(locked)</span>
                </>
              )}
            </span>
            <Meter
              value={t.solved}
              max={t.target}
              color={t.unlocked ? CODING : 'var(--muted)'}
              className="order-last col-span-2 h-1.5 sm:order-none sm:col-span-1"
            />
            <span className="text-right text-muted tabular-nums">
              <span className="text-ink">{t.solved}</span>/{t.target}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

/* ---------- Coding topics as dunes ---------- */

/** One dune per topic, in the order given. Each links to the topic on the roadmap. */
export function TopicDunes({ topics }: { topics: TopicBar[] }) {
  return (
    <ul className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-5 lg:grid-cols-7">
      {topics.map((t) => (
        <li key={t.id} className="min-w-0">
          <Link to={`/roadmap?track=coding&topic=${t.id}`} title={t.name} className="block rounded-md p-1.5 hover:bg-now">
            <TopicDune value={t.target ? t.solved / t.target : 0} locked={!t.unlocked} />
            <span className={`mt-1 line-clamp-2 text-sm leading-snug font-medium ${t.unlocked ? '' : 'text-muted'}`}>
              {shortTopicName(t.name)}
            </span>
            <span className="block text-xs text-muted tabular-nums">
              {t.unlocked ? `${t.solved} of ${t.target}` : 'Locked'}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/* ---------- Syllabus per quant track ---------- */

export function Syllabus({ rows, next }: { rows: Progress['syllabus']; next?: Partial<Record<TrackId, string>> }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.track} className="px-4 py-3 md:px-5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 font-medium">
              <TrackDot color={TRACKS[r.track].color} />
              <span className="truncate">{TRACKS[r.track].short}</span>
            </span>
            <span className="shrink-0 text-sm text-muted tabular-nums">
              {r.total ? `${r.done} of ${r.total}` : 'Weekly drills only'}
            </span>
          </div>
          {r.total > 0 && <Meter value={r.done} max={r.total} color={TRACKS[r.track].color} className="mt-2 h-1.5" />}
          {next?.[r.track] && <p className="mt-1.5 truncate text-sm text-muted">Next: {next[r.track]}</p>}
        </li>
      ))}
    </ul>
  )
}

/* ---------- Solved over time (one topic) ---------- */

export function SolvedLine({ points, topicName }: { points: { date: string; value: number }[]; topicName: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const H = 200
  const m = { top: 14, right: 40, bottom: 26, left: 32 }
  const firstPoint = points[0]!
  const last = points[points.length - 1]!
  const first = firstPoint.date
  const span = Math.max(1, dayDiff(first, last.date))
  const max = Math.max(...points.map((p) => p.value), 1)
  const ticks = niceTicks(max, 4)
  const top = ticks[ticks.length - 1]!
  const innerW = Math.max(0, width - m.left - m.right)
  const innerH = H - m.top - m.bottom
  const x = (d: string) => m.left + (dayDiff(first, d) / span) * innerW
  const y = (v: number) => m.top + innerH - (v / top) * innerH
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join('')
  const area = `${path}L${x(last.date).toFixed(1)},${y(0)}L${x(first).toFixed(1)},${y(0)}Z`
  const xLabels = [firstPoint, points[Math.floor((points.length - 1) / 2)]!, last].filter(
    (p, i, a) => a.findIndex((q) => q.date === p.date) === i,
  )

  function nearest(clientX: number, el: SVGSVGElement) {
    const px = clientX - el.getBoundingClientRect().left
    let best = 0
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - px) < Math.abs(x(points[best]!.date) - px)) best = i
    })
    setActive(best)
  }

  function onKey(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (e.key === 'Home') setActive(0)
    else if (e.key === 'End') setActive(points.length - 1)
    else if (step) setActive((a) => Math.min(points.length - 1, Math.max(0, (a ?? points.length - 1) + step)))
    else return
    e.preventDefault()
  }

  const a = active === null ? null : (points[active] ?? null)
  return (
    <div>
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg
            width={width}
            height={H}
            tabIndex={0}
            role="img"
            aria-label={`${topicName}: ${last.value} solved on ${short(last.date)}, ${firstPoint.value} on ${short(first)}. Use the arrow keys to read each day.`}
            className="block touch-pan-y rounded-md"
            onPointerMove={(e) => nearest(e.clientX, e.currentTarget)}
            onPointerDown={(e) => nearest(e.clientX, e.currentTarget)}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(points.length - 1)}
            onBlur={() => setActive(null)}
            onKeyDown={onKey}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} stroke="var(--line)" />
                <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                  {t}
                </text>
              </g>
            ))}
            {xLabels.map((p, i) => (
              <text
                key={p.date}
                x={x(p.date)}
                y={H - 6}
                textAnchor={i === 0 ? 'start' : i === xLabels.length - 1 ? 'end' : 'middle'}
                className="fill-muted text-[11px]"
              >
                {short(p.date)}
              </text>
            ))}
            <path d={area} fill={CODING} fillOpacity={0.1} />
            <path d={path} fill="none" stroke={CODING} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {a && <line x1={x(a.date)} x2={x(a.date)} y1={m.top} y2={y(0)} stroke="var(--muted)" strokeOpacity={0.5} />}
            <circle cx={x((a ?? last).date)} cy={y((a ?? last).value)} r={4} fill={CODING} stroke="var(--surface)" strokeWidth={2} />
            {!a && (
              <text x={x(last.date) + 8} y={y(last.value)} dy="0.32em" className="fill-ink text-xs font-medium tabular-nums">
                {last.value}
              </text>
            )}
          </svg>
        )}
        {a && width > 0 && <ChartTip x={x(a.date)} y={y(a.value)} width={width} value={`${a.value} solved`} label={short(a.date)} />}
        {width === 0 && <div style={{ height: H }} />}
      </div>
      <DataTable
        caption={`${topicName}, problems solved by day`}
        head={['Date', 'Solved']}
        rows={[...points].reverse().map((p) => [short(p.date), p.value])}
      />
    </div>
  )
}

const dayDiff = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000

/* ---------- Year heatmap ---------- */

const CELL = 11
const STEP = 14
const LEFT = 30
const TOP = 18
const SHADES = ['var(--sunken)', ...[30, 55, 78, 100].map((p) => `color-mix(in srgb, ${CODING} ${p}%, var(--surface))`)]

export function YearHeatmap({ activity, today }: { activity: Progress['activity']; today: string }) {
  const map = buildHeatmap(activity, today)
  const scroller = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState(() => ({ w: map.weeks.length - 1, d: map.weeks[map.weeks.length - 1]!.findLastIndex(Boolean) }))
  const [tip, setTip] = useState<{ x: number; y: number; date: string; count: number } | null>(null)
  const [wrapW, setWrapW] = useState(0)

  // Phones see the most recent weeks first.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [])

  function show(el: Element, date: string, count: number) {
    const box = wrap.current!.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    setWrapW(box.width)
    setTip({ x: r.left - box.left + r.width / 2, y: r.top - box.top, date, count })
  }

  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const mv = moves[e.key]
    if (!mv) return
    e.preventDefault()
    const w = focus.w + mv[0]
    const d = focus.d + mv[1]
    if (w < 0 || w >= map.weeks.length || d < 0 || d > 6 || !map.weeks[w]?.[d]) return
    setFocus({ w, d })
    e.currentTarget.querySelector<SVGRectElement>(`[data-cell="${w}-${d}"]`)?.focus()
  }

  const width = LEFT + map.weeks.length * STEP
  const height = TOP + 7 * STEP
  return (
    <div style={{ maxWidth: width }}>
      <div ref={wrap} className="relative">
        <div ref={scroller} className="overflow-x-auto overscroll-x-contain pb-1">
          <svg
            width={width}
            height={height}
            className="block"
            role="group"
            aria-label={`LeetCode submissions per day for the past year: ${plural(map.total, 'submission')} on ${plural(map.activeDays, 'day')}. Use the arrow keys to move between days.`}
            onKeyDown={onKey}
            onPointerLeave={() => setTip(null)}
          >
            {map.months.map((mo) => (
              <text key={mo.index} x={LEFT + mo.index * STEP} y={11} className="fill-muted text-[11px]">
                {mo.label}
              </text>
            ))}
            {['Mon', 'Wed', 'Fri'].map((label, i) => (
              <text key={label} x={0} y={TOP + i * 2 * STEP + CELL / 2} dy="0.32em" className="fill-muted text-[11px]">
                {label}
              </text>
            ))}
            {map.weeks.map((col, w) =>
              col.map((c, d) =>
                c ? (
                  <rect
                    key={c.date}
                    data-cell={`${w}-${d}`}
                    x={LEFT + w * STEP}
                    y={TOP + d * STEP}
                    width={CELL}
                    height={CELL}
                    rx={2.5}
                    fill={SHADES[heatLevel(c.count, map.max)]}
                    tabIndex={focus.w === w && focus.d === d ? 0 : -1}
                    role="img"
                    aria-label={`${long(c.date)}: ${plural(c.count, 'submission')}`}
                    className="outline-none focus-visible:stroke-ink hover:stroke-ink"
                    strokeWidth={1.5}
                    onPointerEnter={(e) => show(e.currentTarget, c.date, c.count)}
                    onFocus={(e) => {
                      setFocus({ w, d })
                      show(e.currentTarget, c.date, c.count)
                    }}
                    onBlur={() => setTip(null)}
                  />
                ) : null,
              ),
            )}
          </svg>
        </div>
        {tip && <ChartTip x={tip.x} y={tip.y} width={wrapW} value={plural(tip.count, 'submission')} label={long(tip.date)} />}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted">
        <span>
          {plural(map.total, 'submission')} on {plural(map.activeDays, 'day')} in the past year
        </span>
        <span className="flex items-center gap-1" aria-hidden>
          Less
          {SHADES.map((s) => (
            <span key={s} className="size-[11px] rounded-[2.5px]" style={{ background: s }} />
          ))}
          More
        </span>
      </div>
    </div>
  )
}

/* ---------- Weekly minutes ---------- */

const DONE = 'color-mix(in srgb, var(--ink) 82%, var(--surface))'
const PLANNED = 'color-mix(in srgb, var(--ink) 16%, var(--surface))'

export function WeeklyMinutes({ weeks, today }: { weeks: Progress['weekly_minutes']; today: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const H = 220
  const m = { top: 12, right: 8, bottom: 26, left: 36 }
  const thisWeek = weekStart(today)
  const maxMin = Math.max(60, ...weeks.flatMap((w) => [w.planned, w.done, w.budget ?? 0]))
  const ticks = niceTicks(maxMin / 60, 4).map((h) => h * 60)
  const top = ticks[ticks.length - 1]!
  const innerW = Math.max(0, width - m.left - m.right)
  const innerH = H - m.top - m.bottom
  const band = innerW / weeks.length
  const barW = Math.min(24, band * 0.6)
  const y = (v: number) => m.top + innerH - (v / top) * innerH
  const cx = (i: number) => m.left + band * i + band / 2
  const label = (ws: string) => (ws === thisWeek ? 'This week' : short(ws))
  const anyBudget = weeks.some((w) => w.budget !== null)
  const aw = active === null ? undefined : weeks[active]

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <LegendSwatch color={DONE} /> Done
        </span>
        <span className="flex items-center gap-1.5">
          <LegendSwatch color={PLANNED} /> Planned
        </span>
        {anyBudget && (
          <span className="flex items-center gap-1.5">
            <LegendSwatch color="var(--muted)" kind="dash" /> Weekly budget
          </span>
        )}
      </div>
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg width={width} height={H} className="block" role="group" aria-label="Minutes done and planned per week, last 8 weeks">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} stroke="var(--line)" />
                <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                  {t === 0 ? '0' : `${t / 60}h`}
                </text>
              </g>
            ))}
            {weeks.map((w, i) => {
              const plannedH = y(0) - y(w.planned)
              const doneH = y(0) - y(w.done)
              return (
                <g
                  key={w.week_start}
                  tabIndex={0}
                  role="img"
                  aria-label={`${label(w.week_start)}: ${formatMinutes(w.done)} done of ${formatMinutes(w.planned)} planned${w.budget !== null ? `, budget ${formatMinutes(w.budget)}` : ''}`}
                  className="outline-none"
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                >
                  <rect x={cx(i) - band / 2} y={m.top} width={band} height={innerH} fill={active === i ? 'var(--sunken)' : 'transparent'} rx={6} />
                  {w.planned > 0 && <TopRoundedBar x={cx(i) - barW / 2} y={y(w.planned)} w={barW} h={plannedH} fill={PLANNED} />}
                  {w.done > 0 && <TopRoundedBar x={cx(i) - barW / 4} y={y(w.done)} w={barW / 2} h={doneH} fill={DONE} />}
                  {w.budget !== null && (
                    <line
                      x1={cx(i) - barW / 2 - 6}
                      x2={cx(i) + barW / 2 + 6}
                      y1={y(w.budget)}
                      y2={y(w.budget)}
                      stroke="var(--muted)"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                    />
                  )}
                  <text x={cx(i)} y={H - 6} textAnchor="middle" className={`text-[11px] ${w.week_start === thisWeek ? 'fill-ink' : 'fill-muted'}`}>
                    {band >= 56 ? label(w.week_start) : (weeks.length - 1 - i) % 2 ? '' : w.week_start === thisWeek ? 'Now' : short(w.week_start)}
                  </text>
                </g>
              )
            })}
          </svg>
        )}
        {width === 0 && <div style={{ height: H }} />}
        {aw && width > 0 && active !== null && (
          <ChartTip
            x={cx(active)}
            y={y(Math.max(aw.planned, aw.done, aw.budget ?? 0))}
            width={width}
            value={`${formatMinutes(aw.done)} of ${formatMinutes(aw.planned)}`}
            label={`${weekRange(aw.week_start)}${aw.budget !== null ? `, budget ${formatMinutes(aw.budget)}` : ''}`}
          />
        )}
      </div>
      <DataTable
        caption="Minutes per week"
        head={['Week of', 'Done', 'Planned', 'Budget']}
        rows={[...weeks].reverse().map((w) => [
          label(w.week_start),
          formatMinutes(w.done),
          formatMinutes(w.planned),
          w.budget === null ? 'No plan' : formatMinutes(w.budget),
        ])}
      />
    </div>
  )
}

const weekRange = (ws: string) => `${short(ws)} to ${short(addDays(ws, 6))}`

/** A column with a 4px rounded top and a square base. */
function TopRoundedBar({ x, y, w, h, fill }: { x: number; y: number; w: number; h: number; fill: string }) {
  const r = Math.min(4, w / 2, h)
  return (
    <path
      d={`M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`}
      fill={fill}
    />
  )
}
