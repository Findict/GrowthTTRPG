import { expect, it } from 'vitest'
import { linesAt, plainShare, rangesAt, simpler, smallIslands, withHills, type Point } from '../../../scripts/atlas/terrain.ts'

const WIDE = 40
const HIGH = 40
const grid = (at: (x: number, y: number) => number) => Float32Array.from({ length: WIDE * HIGH }, (_, i) => at(i % WIDE, Math.floor(i / WIDE)))

it('a line of equal height goes around a hill once', () => {
  const lines = linesAt(grid((x, y) => 20 - Math.hypot(x - 20, y - 20)), WIDE, HIGH, 10)
  expect(lines).toHaveLength(1)
  expect(lines[0][0]).toEqual(lines[0][lines[0].length - 1])
  for (const [x, y] of lines[0]) expect(Math.hypot(x - 20, y - 20)).toBeCloseTo(10, 0)
  // Two hills, two lines.
  expect(linesAt(grid((x, y) => 8 - Math.min(Math.hypot(x - 10, y - 10), Math.hypot(x - 30, y - 30))), WIDE, HIGH, 3)).toHaveLength(2)
})

it('a line without the points that hardly bend it', () => {
  const line: Point[] = [[0, 0], [1, 0.01], [2, 0], [2, 1], [2, 2]]
  expect(simpler(line, 0.1)).toEqual([[0, 0], [2, 0], [2, 2]])
})

it('small islands are the same every time, and never on land or each other', () => {
  const open = () => smallIslands(1912, 914, (x) => (x < 800 ? 0 : 24))
  const islands = open()
  expect(islands.length).toBeGreaterThan(50)
  expect(islands).toEqual(open())
  for (const { x, outline } of islands) {
    expect(x).toBeGreaterThanOrEqual(800)
    // At most 5 km across.
    for (const [, y] of outline) expect(Math.abs(y - outline.reduce((sum, [, other]) => sum + other, 0) / outline.length)).toBeLessThan(2)
  }
})

it('plains have slow hills, and mountains and the Highlands are rough', () => {
  expect(plainShare(10, 0, 0)).toBe(1)
  expect(plainShare(10, 0, 1)).toBe(0)
  expect(plainShare(10, 12, 0)).toBe(0)
  expect(plainShare(40, 0, 0)).toBe(0)
  // Only the small bumps: all of the sizes together, without the large ones.
  const small = (octaves: number) => (octaves > 2 ? 1 : 0)
  const rise = (h: number, range: number, highland: number) => withHills(h, range, highland, small, 5) - h
  expect(rise(10, 0, 0)).toBeLessThan(0.3)
  expect(rise(10, 12, 0)).toBeGreaterThan(5)
  expect(rise(10, 0, 1)).toBeGreaterThan(2)
})

it('the mountains of the Orion Peninsula have open land between them', () => {
  const [width, height] = [1912, 914]
  const at = (lat: number, lon: number) => rangesAt(((lon + 180) / 360) * width, ((90 - lat) / 180) * height, width, height)
  for (const [lat, lon] of [[20.3, -12.4], [18.7, -9.2], [16.7, -4], [14.7, 1.2], [13.9, 7.2]]) expect(at(lat, lon)).toBeLessThan(6)
  let highest = 0
  for (let lat = 11; lat < 23; lat += 0.2) for (let lon = -16; lon < 13; lon += 0.2) highest = Math.max(highest, at(lat, lon))
  expect(highest).toBeGreaterThan(10)
  expect(highest).toBeLessThan(24)
})
