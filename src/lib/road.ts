/** Lays topics out along a road that winds back and forth, row by row. */
export const ROW = 164
const TOP = 74
const PAD = 36
const MIN_CELL = 150

export interface Point {
  x: number
  y: number
}

export interface Road {
  cell: number
  height: number
  stops: Point[]
  /** One path per stretch: segments[i] runs from stop i to stop i + 1. */
  segments: string[]
}

export function layRoad(count: number, width: number): Road {
  const cols = Math.max(2, Math.min(4, Math.floor((width - 2 * PAD) / MIN_CELL)))
  const cell = (width - 2 * PAD) / cols
  const stops = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols)
    const step = i % cols
    const col = row % 2 ? cols - 1 - step : step
    return { x: PAD + (col + 0.5) * cell, y: TOP + row * ROW + (step % 2 ? 14 : -8) }
  })
  const n = (v: number) => v.toFixed(1)
  const segments = stops.slice(1).map((b, i) => {
    const a = stops[i]!
    if ((i + 1) % cols === 0) {
      // Turn: swing out past the edge of the row and come back in one row down.
      const out = (Math.floor(i / cols) % 2 ? -1 : 1) * ((cell / 2 + PAD - 20) / 0.75)
      return `M${n(a.x)} ${n(a.y)}C${n(a.x + out)} ${n(a.y)} ${n(b.x + out)} ${n(b.y)} ${n(b.x)} ${n(b.y)}`
    }
    const mid = (a.x + b.x) / 2
    return `M${n(a.x)} ${n(a.y)}C${n(mid)} ${n(a.y)} ${n(mid)} ${n(b.y)} ${n(b.x)} ${n(b.y)}`
  })
  const rows = Math.ceil(count / cols)
  return { cell, height: rows * ROW + 24, stops, segments }
}
