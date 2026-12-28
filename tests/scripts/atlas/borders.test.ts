import { expect, it } from 'vitest'
import { courseThrough, divide, linesBetween, ontoRivers, regrow, smoothed, withoutLoose } from '../../../scripts/atlas/borders.ts'
import type { Point } from '../../../scripts/atlas/terrain.ts'

const [WIDE, HIGH] = [60, 40]
const everywhere = new Uint8Array(WIDE * HIGH).fill(255)
/** Two areas, with a straight line down the middle. */
const halves = () => Uint16Array.from({ length: WIDE * HIGH }, (_, i) => (i % WIDE < 30 ? 1 : 2))

it('a border moves to the river next to it', () => {
  const areas = halves()
  regrow({ width: WIDE, height: HIGH, areas, land: everywhere, most: 10, hard: (i) => (i % WIDE === 35 ? 200 : 0) })
  for (let y = 0; y < HIGH; y++) {
    expect(areas[y * WIDE + 33]).toBe(1)
    expect(areas[y * WIDE + 37]).toBe(2)
  }
  expect(areas.every((area) => area > 0)).toBe(true)
})

it('a border does not go further than it may', () => {
  const areas = halves()
  regrow({ width: WIDE, height: HIGH, areas, land: everywhere, most: 5, hard: (i) => (i % WIDE === 45 ? 200 : 0) })
  for (let y = 0; y < HIGH; y++) expect([areas[y * WIDE + 20], areas[y * WIDE + 40]]).toEqual([1, 2])
})

it('what else is up for grabs goes to the nearest too', () => {
  const areas = halves()
  // Far from the border, and closed off from the rest of area 1.
  regrow({ width: WIDE, height: HIGH, areas, land: everywhere, most: 5, hard: (i) => (i % WIDE === 15 ? 900 : 0), also: (i) => i % WIDE >= 15 && i % WIDE < 30 })
  for (let y = 0; y < HIGH; y++) expect([areas[y * WIDE + 10], areas[y * WIDE + 20]]).toEqual([1, 2])
})

it('a course goes through its points, and along whatever is easy in between', () => {
  // A river that goes down and comes back up.
  const isRiver = (x: number, y: number) => (y === 30 && x >= 10 && x <= 50) || ((x === 10 || x === 50) && y >= 10 && y <= 30)
  const course = courseThrough([[10, 10], [50, 10]], WIDE, HIGH, (i) => (isRiver(i % WIDE, Math.floor(i / WIDE)) ? 0.1 : 1))
  expect([course[0], course[course.length - 1]]).toEqual([[10, 10], [50, 10]])
  expect(course.filter(([x, y]) => isRiver(x, y)).length).toBeGreaterThan(70)
  // Never more than a pixel at a time.
  for (let n = 1; n < course.length; n++) expect(Math.max(Math.abs(course[n][0] - course[n - 1][0]), Math.abs(course[n][1] - course[n - 1][1]))).toBe(1)
})

it('two areas are divided along a line, and the others stay as they are', () => {
  const areas = Uint16Array.from({ length: WIDE * HIGH }, (_, i) => (Math.floor(i / WIDE) >= 30 ? 3 : i % WIDE < 30 ? 1 : 2))
  const isLine = Uint8Array.from({ length: WIDE * HIGH }, (_, i) => Number(i % WIDE === 40))
  divide({ width: WIDE, height: HIGH, areas, land: everywhere }, [5, 55], isLine)
  for (let y = 0; y < HIGH; y++) expect([38, 42].map((x) => areas[y * WIDE + x])).toEqual(y >= 30 ? [3, 3] : [1, 2])
  expect(areas.every((area) => area > 0)).toBe(true)
})

it('three areas have three borders, from the edge to where they meet', () => {
  const areas = Uint16Array.from({ length: WIDE * HIGH }, (_, i) => (Math.floor(i / WIDE) < 20 ? 1 : i % WIDE < 30 ? 2 : 3))
  const lines = linesBetween(areas, everywhere, WIDE, HIGH)
  expect(lines).toHaveLength(3)
  for (const line of lines) expect([line[0], line[line.length - 1]]).toContainEqual([29.5, 19.5])
  // Without land there's no border.
  expect(linesBetween(areas, new Uint8Array(WIDE * HIGH), WIDE, HIGH)).toEqual([])
})

it('a smoothed border has no corners, and the same ends', () => {
  const stairs = Array.from({ length: 41 }, (_, n): Point => [Math.ceil(n / 2), Math.floor(n / 2)])
  const line = smoothed(stairs, 30)
  expect([line[0], line[40]]).toEqual([stairs[0], stairs[40]])
  for (const [x, y] of line.slice(5, -5)) expect(Math.abs(x - y - 0.5)).toBeLessThan(0.1)
})

it('a border along a river has every bend of it, also in a loop', () => {
  // Along y = 0, with a loop that the line itself cuts off.
  const river = Array.from({ length: 41 }, (_, n) => ({ x: n < 20 ? n : n < 24 ? 20 : n - 4, y: n < 20 ? 0 : n < 24 ? (n - 19) * 0.7 : 0 }))
  const nearest = ([x, y]: Point): [number, number] | null => {
    const away = river.map((point) => Math.hypot(point.x - x, point.y - y))
    const least = Math.min(...away)
    return least < 0.6 ? [0, away.indexOf(least)] : null
  }
  const line = Array.from({ length: 50 }, (_, n): Point => [n, 0.3])
  const made = ontoRivers(line, nearest, [river], 8)
  expect(made.filter((point) => point.river)).toHaveLength(41)
  expect(Math.max(...made.map(({ at }) => at[1]))).toBeCloseTo(2.8)
  expect(made[made.length - 1].at).toEqual([49, 0.3])
})

it('a border that just crosses a river goes on', () => {
  const line = Array.from({ length: 40 }, (_, n): Point => [n, 0])
  expect(ontoRivers(line, ([x]) => (x >= 10 && x <= 13 ? [0, 0] : null), [[{ x: 11, y: 0 }]], 8).some((point) => point.river)).toBe(false)
})

it('a small loose piece goes to the area around it, but an island stays', () => {
  const areas = halves()
  const land = Uint8Array.from(everywhere)
  for (let y = 0; y < HIGH; y++) for (let x = 45; x < 60; x++) land[y * WIDE + x] = x > 49 && x < 54 && y < 5 ? 255 : 0
  for (let y = 10; y < 14; y++) for (let x = 36; x < 40; x++) areas[y * WIDE + x] = 1
  for (let y = 0; y < 5; y++) for (let x = 50; x < 54; x++) areas[y * WIDE + x] = 3
  withoutLoose({ width: WIDE, height: HIGH, areas, land, most: 50 })
  expect(areas[11 * WIDE + 37]).toBe(2)
  expect(areas[11 * WIDE + 10]).toBe(1)
  expect(areas[2 * WIDE + 52]).toBe(3)
})
