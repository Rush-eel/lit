import { expect, it } from 'vitest'
import { layRoad, ROW } from './road'

it.each([320, 390, 580, 900])('winds back and forth inside %ipx', (width) => {
  const { stops, segments, height, cell } = layRoad(17, width)
  expect(stops).toHaveLength(17)
  expect(segments).toHaveLength(16)
  for (const { x, y } of stops) {
    expect(x - cell / 2).toBeGreaterThanOrEqual(0)
    expect(x + cell / 2).toBeLessThanOrEqual(width)
    expect(y).toBeLessThan(height - 60)
  }
  const cols = stops.filter((s) => s.y < ROW).length
  // The next row starts right below where the last one ended.
  expect(stops[cols]!.x).toBeCloseTo(stops[cols - 1]!.x)
  expect(stops[cols]!.y).toBeGreaterThan(stops[cols - 1]!.y)
})

it('copes with one stop', () => {
  expect(layRoad(1, 390).segments).toEqual([])
})
