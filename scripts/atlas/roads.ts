// Finds the way for the paths on the globe: the easiest one over the real heights and rivers, from one place to the next.
// Run it with "npm run atlas -- --paths" after changing where a path goes (src/data/json/atlas-paths.json) or the land it
// goes over. What it finds is kept in that file, so the images and the app have the same path. Bridges are put on it every
// time the images are made.

import type { City } from './city.ts'
import type { Path } from './detail.ts'
import { bump } from './paint.ts'
import { Queue, simpler, type Point } from './terrain.ts'

export interface Ground {
  /** Metres above the sea. */
  high: number
  /** Kilometres from the nearest water. Below 0: in it. */
  dry: number
}

/** Kilometres from one place that's looked at to the next. */
const STEP = 0.15
/** How much harder a kilometre is over water: that takes a bridge. */
const WATER = 14
/** Every way to go on from a place: the eight around it, and the ones in between. */
const WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1]]

/** The easiest way from one place to another. In kilometres, to the east and to the south. */
export function easiest(from: Point, to: Point, groundAt: (x: number, y: number) => Ground): Point[] {
  const seen = new Map<string, { x: number; y: number; ground: Ground; cost: number; before?: string; done?: boolean }>()
  const keys: string[] = []
  const queue = new Queue()
  const keyOf = (i: number, j: number) => `${i},${j}`
  const [endI, endJ] = [Math.round((to[0] - from[0]) / STEP), Math.round((to[1] - from[1]) / STEP)]
  const visit = (i: number, j: number, cost: number, before?: string) => {
    const key = keyOf(i, j)
    let place = seen.get(key)
    if (place && place.cost <= cost) return
    if (!place) {
      const [x, y] = [from[0] + i * STEP, from[1] + j * STEP]
      place = { x, y, ground: groundAt(x, y), cost }
      seen.set(key, place)
    }
    Object.assign(place, { cost, before })
    keys.push(key)
    // The rest is at least as far as in a straight line.
    queue.add(keys.length - 1, cost + Math.hypot(endI - i, endJ - j) * STEP * 0.7)
  }
  visit(0, 0, 0)
  while (queue.size) {
    const key = keys[queue.take()]
    const here = seen.get(key)!
    if (here.done) continue
    here.done = true
    if (key === keyOf(endI, endJ)) break
    const [i, j] = key.split(',').map(Number)
    for (const [di, dj] of WAYS) {
      const next = keyOf(i + di, j + dj)
      if (seen.get(next)?.done) continue
      const [x, y] = [from[0] + (i + di) * STEP, from[1] + (j + dj) * STEP]
      const there = seen.get(next)?.ground ?? groundAt(x, y)
      const far = Math.hypot(di, dj) * STEP
      const steep = Math.abs(there.high - here.ground.high) / (far * 1000)
      // Not too close along the water either: it's wet there. And never quite straight.
      const wet = there.dry < 0 || here.ground.dry < 0 ? WATER : there.dry < 0.12 ? 2 : 1
      visit(i + di, j + dj, here.cost + far * (0.75 + bump(x / 1.4, y / 1.4, 3.5) * 0.35 + bump(x / 0.5, y / 0.5, 7.5) * 0.2 + (steep / 0.07) ** 2) * wet, key)
    }
  }
  const way: Point[] = []
  for (let key: string | undefined = keyOf(endI, endJ); key; key = seen.get(key)?.before) {
    const place = seen.get(key)
    if (place) way.push([place.x, place.y])
  }
  return way.reverse()
}

/** Without corners: each one is cut off, twice. The ends stay. */
export function rounded(line: Point[], times = 2): Point[] {
  for (let n = 0; n < times; n++) {
    line = [line[0], ...line.slice(1).flatMap(([bx, by], i): Point[] => [[line[i][0] * 0.75 + bx * 0.25, line[i][1] * 0.75 + by * 0.25], [line[i][0] * 0.25 + bx * 0.75, line[i][1] * 0.25 + by * 0.75]]), line[line.length - 1]]
  }
  return line
}

/** A point for every so many kilometres. */
export function every(line: Point[], apart: number): Point[] {
  const found: Point[] = [line[0]]
  let left = apart
  for (let i = 1; i < line.length; i++) {
    let [ax, ay] = line[i - 1]
    const [bx, by] = line[i]
    for (let far = Math.hypot(bx - ax, by - ay); far >= left; far = Math.hypot(bx - ax, by - ay)) {
      ;[ax, ay] = [ax + ((bx - ax) * left) / far, ay + ((by - ay) * left) / far]
      found.push([ax, ay])
      left = apart
    }
    left -= Math.hypot(bx - ax, by - ay)
  }
  return [...found, line[line.length - 1]]
}

/** Makes a path straight where it goes over water, from one bank to the other. Returns where that is, too. */
export function withBridges(line: Point[], dryAt: (x: number, y: number) => number): { line: Point[]; bridges: [Point, Point][] } {
  /** Kilometres a bridge begins before the water. */
  const BANK = 0.02
  const points = every(line, 0.01)
  const wet = points.map(([x, y]) => dryAt(x, y) < BANK)
  const kept: Point[] = []
  const bridges: [Point, Point][] = []
  for (let n = 0; n < points.length; n++) {
    if (!wet[n]) {
      kept.push(points[n])
      continue
    }
    let end = n
    // Two arms of water with a bit of a sandbank in between: one bridge.
    for (let next = n; next < points.length && next < end + 8; next++) if (wet[next]) end = next
    const [from, to] = [points[Math.max(0, n - 1)], points[Math.min(points.length - 1, end + 1)]]
    // Along the bank isn't over the water.
    const over = Array.from({ length: 9 }, (_, k) => dryAt(from[0] + ((to[0] - from[0]) * (k + 0.5)) / 9, from[1] + ((to[1] - from[1]) * (k + 0.5)) / 9))
    if (Math.min(...over) < 0) bridges.push([from, to])
    kept.push(to)
    n = end + 1
  }
  return { line: kept, bridges }
}

export type Degrees = [number, number]
export type Survey = (lat: number, lon: number) => Ground

/** Degrees as kilometres and back, around one place: flat enough for a few hundred kilometres. */
export function flatAround(middle: number, kmPerDegree: number) {
  const across = kmPerDegree * Math.cos((middle * Math.PI) / 180)
  return {
    toKm: ([lat, lon]: Degrees): Point => [lon * across, -lat * kmPerDegree],
    toDegrees: ([x, y]: Point): Degrees => [Number((-y / kmPerDegree).toFixed(5)), Number((x / across).toFixed(5))],
  }
}

/** The way through all of these places, with a bridge wherever it crosses water. */
export function layPath(through: Degrees[], survey: Survey, kmPerDegree: number): Omit<Path, 'surface'> {
  const middle = through.reduce((sum, [lat]) => sum + lat, 0) / through.length
  const { toKm, toDegrees } = flatAround(middle, kmPerDegree)
  const groundAt = (x: number, y: number) => {
    const [lat, lon] = toDegrees([x, y])
    return survey(lat, lon)
  }
  // Each part is rounded by itself, so it really goes through every place.
  const parts = through.slice(1).map((to, n) => {
    const [from, until] = [toKm(through[n]), toKm(to)]
    const way = easiest(from, until, groundAt)
    // The last step ends near the place, on the grid that was looked at.
    return rounded([...way.slice(0, -1), until])
  })
  const { line, bridges } = withBridges(parts.flatMap((part, n) => (n ? part.slice(1) : part)), (x, y) => groundAt(x, y).dry)
  return { line: simpler(line, 0.003).map(toDegrees), bridges: bridges.map(([from, to]) => [toDegrees(from), toDegrees(to)]) }
}

const kmBetween = (a: Degrees, b: Degrees, kmPerDegree: number) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * kmPerDegree

/** Where a path meets another one: the nearest place on it, but rather a bit further than across the water. */
export function meeting(from: Degrees, line: Degrees[], survey: Survey, kmPerDegree: number): Degrees {
  const { toKm, toDegrees } = flatAround(from[0], kmPerDegree)
  let [least, found] = [Infinity, line[0]]
  for (const at of every(line.map(toKm), 0.2).map(toDegrees)) {
    const away = kmBetween(from, at, kmPerDegree)
    if (away > least) continue
    const wet = Array.from({ length: 24 }, (_, n) => (n + 0.5) / 24).filter((t) => survey(from[0] + (at[0] - from[0]) * t, from[1] + (at[1] - from[1]) * t).dry < 0).length
    const effort = away * (1 + (wet / 24) * WATER)
    if (effort < least) [least, found] = [effort, at]
  }
  // One of its own points, so the two really meet.
  return line.reduce((best, at) => (kmBetween(at, found, kmPerDegree) < kmBetween(best, found, kmPerDegree) ? at : best))
}

/** The bridges of a path, for drawing them. */
export const bridgesOf = ({ id, surface, wide, bridges }: Path & { id: string }, kmPerDegree: number): City[] =>
  bridges.map(([from, to], n) => ({
    id: `${id}-bridge-${n}`,
    lat: (from[0] + to[0]) / 2,
    lon: (from[1] + to[1]) / 2,
    size: (kmBetween(from, to, kmPerDegree) + 0.05) / 1.5,
    style: surface === 'stone' ? 'stonebridge' : 'bridge',
    wide,
    roads: [[from, to]],
  }))

/** The parts of the paths that go through a city's drawing. */
export function roadsIn({ lat, lon, size }: { lat: number; lon: number; size: number }, paths: Pick<Path, 'line'>[], kmPerDegree: number): Degrees[][] {
  const reach = size * 1.6
  return paths.flatMap(({ line }) => {
    const found: Degrees[][] = []
    let last = -2
    line.forEach((to, n) => {
      if (!n) return
      const from = line[n - 1]
      const [ax, ay, bx, by] = [from, to].flatMap(([north, east]) => [(east - lon) * Math.cos((lat * Math.PI) / 180) * kmPerDegree, (north - lat) * kmPerDegree])
      const long = (bx - ax) ** 2 + (by - ay) ** 2
      const t = long ? Math.min(1, Math.max(0, -(ax * (bx - ax) + ay * (by - ay)) / long)) : 0
      if (Math.hypot(ax + (bx - ax) * t, ay + (by - ay) * t) > reach) return
      if (last !== n - 1) found.push([from])
      found[found.length - 1].push(to)
      last = n
    })
    return found
  })
}
