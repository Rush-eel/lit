import { Check, Lock } from 'lucide-react'
import type { RoadmapTopic } from '../api/types'
import { layRoad, ROW } from '../lib/road'
import { isDone, topicProgress } from '../lib/roadmap'
import { useWidth } from './charts'
import { Flag, Palm, Traveller } from './Dunes'

/** A track as a road through the desert: one stop per topic, the finished stretches walked. */
export function RoadMap({
  topics,
  color,
  here,
  open,
  controls,
  onSelect,
}: {
  topics: RoadmapTopic[]
  color: string
  here: string | undefined
  open: string | undefined
  controls: string
  onSelect: (id: string) => void
}) {
  const [box, measured] = useWidth<HTMLDivElement>()
  const width = measured || 390
  const { cell, height, stops, segments } = layRoad(topics.length, width)
  const last = stops[stops.length - 1]
  const walked = topics.map(isDone)
  return (
    <div ref={box} className="relative overflow-hidden" style={{ height }}>
      <svg aria-hidden width={width} height={height} className="absolute inset-0">
        {Array.from({ length: Math.ceil(height / ROW) }, (_, i) => (
          <Drift key={i} x={i % 2 ? width * 0.02 : width * 0.42} y={i * ROW + 66} w={width * 0.56} />
        ))}
        <g fill="none" strokeLinecap="round">
          {segments.map((d, i) => !walked[i] && <path key={i} d={d} stroke="var(--road-ahead)" strokeWidth="20" />)}
          {segments.map((d, i) => walked[i] && <path key={i} d={d} stroke="var(--road)" strokeWidth="20" />)}
          {segments.map((d, i) => (
            <path key={i} d={d} stroke="var(--surface)" strokeWidth="2" strokeDasharray="8 10" opacity={walked[i] ? 0.9 : 0.6} />
          ))}
        </g>
      </svg>
      <ol>
        {topics.map((t, i) => {
          const { x, y } = stops[i]!
          return (
            <li key={t.id} className="absolute -translate-x-1/2" style={{ left: x, top: y - 26, width: cell - 12 }}>
              <Stop
                topic={t}
                number={i + 1}
                color={color}
                here={t.id === here}
                open={t.id === open}
                controls={controls}
                onSelect={() => onSelect(t.id)}
              />
            </li>
          )
        })}
      </ol>
      {last && <Flag className="pointer-events-none absolute h-12 w-auto" style={{ left: last.x + (walked[walked.length - 1] ? -50 : 22), top: last.y - 52 }} />}
    </div>
  )
}

/** A low dune behind the road. */
function Drift({ x, y, w }: { x: number; y: number; w: number }) {
  const at = (fx: number, fy: number) => `${(x + fx * w).toFixed(0)} ${(y + fy * 60).toFixed(0)}`
  return (
    <g opacity="0.35">
      <path d={`M${at(0, 1)}C${at(0.2, 0.9)} ${at(0.35, 0.3)} ${at(0.5, 0)}C${at(0.62, 0.4)} ${at(0.8, 0.95)} ${at(1, 1)}Z`} fill="var(--dune-1)" />
      <path d={`M${at(0.5, 0)}C${at(0.62, 0.4)} ${at(0.8, 0.95)} ${at(1, 1)}H${(x + 0.46 * w).toFixed(0)}C${at(0.56, 0.6)} ${at(0.45, 0.4)} ${at(0.5, 0)}Z`} fill="var(--dune-2)" />
    </g>
  )
}

function Stop({
  topic: t,
  number,
  color,
  here,
  open,
  controls,
  onSelect,
}: {
  topic: RoadmapTopic
  number: number
  color: string
  here: boolean
  open: boolean
  controls: string
  onSelect: () => void
}) {
  const { done, total } = topicProgress(t)
  const finished = isDone(t)
  const turn = finished ? 1 : total ? Math.min(1, done / total) : 0
  const state = finished ? 'Done' : t.locked ? 'Locked' : total ? `${done} of ${total}` : 'Weekly'
  return (
    <button
      type="button"
      id={`topic-${t.id}`}
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      aria-current={here ? 'step' : undefined}
      onClick={onSelect}
      className="group relative flex w-full scroll-my-24 flex-col items-center rounded-md text-center"
    >
      {here && <Traveller className="absolute top-[-14px] left-[calc(50%-50px)] h-10 w-auto" />}
      {finished && <Palm className="absolute top-[-12px] left-[calc(50%+20px)] h-12 w-auto" />}
      <span
        className="grid size-[52px] place-items-center rounded-full border-2 border-surface transition-transform group-hover:scale-105"
        style={{ background: `conic-gradient(${t.locked && !finished ? 'var(--muted)' : color} ${turn}turn, var(--line) 0)` }}
      >
        <span
          className={`grid size-[38px] place-items-center rounded-full font-serif text-lg tabular-nums ${finished ? 'text-surface' : t.locked ? 'bg-sunken text-muted' : 'bg-surface'}`}
          style={finished ? { background: color } : undefined}
        >
          {finished ? <Check aria-hidden className="size-5" strokeWidth={3} /> : t.locked ? <Lock aria-hidden className="size-4" /> : number}
        </span>
      </span>
      <span
        className={`mt-1 max-w-full rounded-md px-2 py-1 ${open ? 'bg-ink text-bg' : 'bg-surface/90 group-hover:bg-now'}`}
      >
        <span className={`line-clamp-2 text-sm leading-tight ${t.locked && !open ? 'text-muted' : 'font-medium'}`}>{t.name}</span>
        <span className={`block text-xs tabular-nums ${open ? '' : 'text-muted'}`}>
          {here && 'You are here, '}
          {here ? state.toLowerCase() : state}
        </span>
      </span>
    </button>
  )
}
