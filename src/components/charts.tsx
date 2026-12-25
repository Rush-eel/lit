import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

/** Width of an element, kept up to date. 0 until measured (and always in jsdom). */
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => entry && setWidth(Math.round(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}

/** A small readout floated above a point, inside a `relative` parent. Value first, label second. */
export function ChartTip({ x, y, value, label, width }: { x: number; y: number; value: ReactNode; label: ReactNode; width: number }) {
  // Keep it inside the parent: shift the anchor instead of overflowing the edges.
  const half = 70
  const left = Math.min(Math.max(x, half), Math.max(half, width - half))
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-center text-xs whitespace-nowrap shadow-sm"
      style={{ left, top: y - 8 }}
    >
      <div className="text-sm font-semibold text-ink">{value}</div>
      <div className="text-muted">{label}</div>
    </div>
  )
}

export function LegendSwatch({ color, kind = 'box' }: { color: string; kind?: 'box' | 'line' | 'dash' }) {
  if (kind === 'box') return <span aria-hidden className="inline-block size-2.5 rounded-[3px]" style={{ background: color }} />
  return (
    <svg aria-hidden width="16" height="4" className="inline-block">
      <line x1="1" x2="15" y1="2" y2="2" stroke={color} strokeWidth={kind === 'dash' ? 1.5 : 2} strokeDasharray={kind === 'dash' ? '4 3' : undefined} strokeLinecap="round" />
    </svg>
  )
}

/** The same numbers as a chart, as a plain table behind a disclosure. */
export function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <details className="mt-2 text-sm">
      <summary className="inline-flex min-h-10 items-center text-muted hover:text-ink">Show as table</summary>
      <div className="max-h-72 overflow-auto rounded-lg border border-line">
        <table className="w-full tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-surface text-left text-muted">
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={`px-3 py-1.5 font-medium ${i ? 'text-right' : ''}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j} className={`px-3 py-1.5 ${j ? 'text-right' : ''}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

/** A thin meter: the unfilled track is a light step of the same colour. */
export function Meter({ value, max, color, label, className = 'h-1.5' }: { value: number; max: number; color: string; label?: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`overflow-hidden rounded-full ${className}`}
      style={{ background: `color-mix(in srgb, ${color} 18%, var(--surface))` }}
    >
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color, minWidth: value > 0 ? 4 : 0 }} />
    </div>
  )
}
