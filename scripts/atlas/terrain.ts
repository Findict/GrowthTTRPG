// What the generator's map doesn't have: islands too small for it, small rivers and lakes, and lines of equal height.
// Everything here is in pixels of the map (about 2 km), and always comes out the same for the same map.

import { bump, bumpsAt } from './paint.ts'

export type Point = [number, number]

/** Random numbers from 0 to 1, the same ones every time. */
function randomFrom(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------- Small islands ----------

/** Where small islands are, in degrees, and how many. `coast`: only this many pixels from larger land, at most. */
interface Waters {
  south: number
  north: number
  west: number
  east: number
  count: number
  coast?: number
}
const WATERS: Waters[] = [
  // Lamia: everywhere around it.
  { south: -10, north: 27, west: -54, east: -8, count: 130 },
  // The Northern Ocean: a few, far apart.
  { south: 43, north: 57, west: -140, east: 100, count: 45 },
  // Symbia.
  { south: -60, north: -29, west: 22, east: 72, count: 75 },
  // Off the coast of Junggo.
  { south: -24, north: 20, west: 66, east: 104, count: 55, coast: 22 },
]

export interface Islet {
  x: number
  y: number
  outline: Point[]
}

/** Islands of 2 to 4 km across: room for a hundred people or so. `toLand`: how far a place is from larger land, up to `most`. */
export function smallIslands(width: number, height: number, toLand: (x: number, y: number, most: number) => number): Islet[] {
  const random = randomFrom(983)
  const found: Islet[] = []
  for (const { south, north, west, east, count, coast = Infinity } of WATERS) {
    let made = 0
    for (let tries = 0; tries < count * 60 && made < count; tries++) {
      const [lat, lon] = [south + random() * (north - south), west + random() * (east - west)]
      const [x, y] = [((lon + 180) / 360) * width, ((90 - lat) / 180) * height]
      // In groups rather than evenly spread.
      if (bump(x / 15, y / 15, 3.5) < random() * 0.9 - 0.3) continue
      const across = Math.cos((lat * Math.PI) / 180)
      const away = toLand(x, y, 24)
      if (away < 2.2 || away > coast) continue
      if (found.some((other) => Math.hypot((other.x - x) * across, other.y - y) < 2.6)) continue
      const [size, long, turn, seed] = [0.4 + random() ** 2 * 0.65, 1 + random() * 0.6, random() * Math.PI, random() * 100]
      const outline = Array.from({ length: 22 }, (_, n): Point => {
        const angle = (n / 22) * 2 * Math.PI
        const r = size * (1 + bump(Math.cos(angle) * 1.3 + seed, Math.sin(angle) * 1.3, seed) * 0.45)
        const [a, b] = [Math.cos(angle) * r * long, (Math.sin(angle) * r) / long]
        return [x + (a * Math.cos(turn) - b * Math.sin(turn)) / across, y + a * Math.sin(turn) + b * Math.cos(turn)]
      })
      found.push({ x, y, outline })
      made++
    }
  }
  return found
}

// ---------- Lines of equal height ----------

/** The lines around everything above `level`, in a grid of numbers. Those that end at the grid's edge aren't closed. */
export function linesAt(grid: Float32Array, wide: number, high: number, level: number): Point[][] {
  // Each square of four numbers has at most two pieces of line in it, from one side to another. A side's own number links them.
  const next = new Map<number, number[]>()
  const side = (x: number, y: number, down: boolean) => (y * wide + x) * 2 + (down ? 1 : 0)
  const link = (a: number, b: number) => {
    for (const [from, to] of [[a, b], [b, a]]) next.set(from, [...(next.get(from) ?? []), to])
  }
  for (let y = 0; y < high - 1; y++) {
    for (let x = 0; x < wide - 1; x++) {
      const i = y * wide + x
      const [a, b, c, d] = [grid[i] > level, grid[i + 1] > level, grid[i + wide + 1] > level, grid[i + wide] > level]
      if (a === b && b === c && c === d) continue
      const [top, right, bottom, left] = [side(x, y, false), side(x + 1, y, true), side(x, y + 1, false), side(x, y, true)]
      const crossed = [a !== b && top, b !== c && right, c !== d && bottom, d !== a && left].filter((s) => s !== false)
      if (crossed.length === 2) link(crossed[0], crossed[1])
      else if (a) (link(top, right), link(bottom, left))
      else (link(top, left), link(bottom, right))
    }
  }
  const place = (s: number): Point => {
    const [i, down] = [s >> 1, s & 1]
    const [x, y] = [i % wide, Math.floor(i / wide)]
    const [from, to] = [grid[i], grid[down ? i + wide : i + 1]]
    const part = (level - from) / (to - from)
    return down ? [x, y + part] : [x + part, y]
  }
  const lines: Point[][] = []
  const done = new Set<number>()
  // First the ones with an end, from there.
  const starts = [...next.keys()].filter((s) => next.get(s)!.length === 1)
  for (const start of [...starts, ...next.keys()]) {
    if (done.has(start)) continue
    const line: number[] = []
    for (let at: number | undefined = start; at !== undefined; at = next.get(at)!.find((other) => !done.has(other))) {
      done.add(at)
      line.push(at)
    }
    if (line.length > 2 && next.get(start)!.length === 2) line.push(start)
    lines.push(line.map(place))
  }
  return lines
}

/** Without the points that hardly bend it. */
export function simpler(line: Point[], most: number): Point[] {
  if (line.length < 3) return line
  const [a, b] = [line[0], line[line.length - 1]]
  const long = Math.hypot(b[0] - a[0], b[1] - a[1])
  let [furthest, at] = [0, 0]
  for (let n = 1; n < line.length - 1; n++) {
    const [x, y] = [line[n][0] - a[0], line[n][1] - a[1]]
    const away = long < 1e-6 ? Math.hypot(x, y) : Math.abs(x * (b[1] - a[1]) - y * (b[0] - a[0])) / long
    if (away > furthest) [furthest, at] = [away, n]
  }
  if (furthest <= most) return [a, b]
  return [...simpler(line.slice(0, at + 1), most).slice(0, -1), ...simpler(line.slice(at), most)]
}

// ---------- Small rivers and lakes ----------

/** The lowest one first. */
export class Queue {
  private places: number[] = []
  private heights: number[] = []
  get size() {
    return this.places.length
  }
  add(place: number, height: number) {
    const { places, heights } = this
    let n = places.length
    while (n > 0) {
      const up = (n - 1) >> 1
      if (heights[up] <= height) break
      places[n] = places[up]
      heights[n] = heights[up]
      n = up
    }
    places[n] = place
    heights[n] = height
  }
  take(): number {
    const { places, heights } = this
    const first = places[0]
    const [place, height] = [places.pop()!, heights.pop()!]
    const size = places.length
    if (!size) return first
    let n = 0
    for (;;) {
      let down = n * 2 + 1
      if (down >= size) break
      if (down + 1 < size && heights[down + 1] < heights[down]) down++
      if (heights[down] >= height) break
      places[n] = places[down]
      heights[n] = heights[down]
      n = down
    }
    places[n] = place
    heights[n] = height
    return first
  }
}

// ---------- Mountains ----------

/** Ranges that aren't on the generator's map, along these places ([north, east] in degrees). */
interface Range {
  line: [number, number][]
  /** From its middle to its foot, in pixels. */
  wide: number
  /** How much higher the land is there, in the map's own units: 20 for proper mountains, 10 for hills. */
  high: number
  /** Not one ridge but separate groups of peaks, with open land between them: always at these places, and at others where it happens to be. */
  passes?: [number, number][]
}
const RANGES: Range[] = [
  // Axon: between the north and the south, but not all the way to either coast.
  { line: [[-20.3, -77.5], [-22, -71.5], [-25.5, -67], [-27.5, -62.5], [-29.3, -57], [-32.3, -53], [-35.5, -48.5]], wide: 14, high: 21 },
  // Its hills between the north and Harland.
  { line: [[-23.5, -97], [-20, -91], [-17.5, -85]], wide: 9, high: 11 },
  // The east of Norge.
  { line: [[37, 69], [33, 74], [28.5, 77.5], [23.5, 77.5]], wide: 15, high: 16 },
  // Manchin: hills between the desert and the forests of the south coast.
  { line: [[-12, 14], [-13, 22], [-15, 30], [-12.5, 37], [-13, 44]], wide: 9, high: 11 },
  // Junggo, along its middle.
  { line: [[13, 79], [8, 75], [2, 72], [-6, 73]], wide: 8, high: 10 },
  // The Orion Peninsula: low mountains along its middle, in pieces. There's always a way to the other coast without climbing.
  {
    line: [[21.6, -14.8], [19.6, -11], [17.8, -7], [16.4, -3.5], [15.2, -0.5], [14.2, 3], [14.2, 6.5], [13, 9], [13.6, 12]],
    wide: 11,
    high: 16,
    passes: [[20.3, -12.4], [18.7, -9.2], [16.7, -4], [14.7, 1.2], [13.9, 7.2]],
  },
  // Socco.
  { line: [[45, -104], [39, -101], [33, -103]], wide: 11, high: 13 },
  // Byrria.
  { line: [[-40, -15], [-46, -10], [-50, -12]], wide: 8, high: 8 },
]

interface Peak { x: number; y: number; high: number; long: number; short: number; east: number; south: number }
const made = new Map<unknown, Peak[]>()
/** The peaks of a range with passes: every few kilometres one, to either side of its line. Always the same ones. */
function peaksOf(line: [number, number][], wide: number, passes: [number, number][], width: number, height: number): Peak[] {
  const before = made.get(line)
  if (before) return before
  const at = ([lat, lon]: [number, number]): Point => [((lon + 180) / 360) * width, ((90 - lat) / 180) * height]
  const open = passes.map(at)
  const peaks: Peak[] = []
  // From 0 to 1, without any order in it.
  const chance = (n: number) => (Math.sin(n * 127.1 + 31.7) * 43758.5453) % 1 / 2 + 0.5
  let n = 0
  for (let k = 1; k < line.length; k++) {
    const [[ax, ay], [bx, by]] = [at(line[k - 1]), at(line[k])]
    const across = Math.cos(Math.PI / 2 - (ay / height) * Math.PI)
    const [dx, dy] = [(bx - ax) * across, by - ay]
    const far = Math.hypot(dx, dy)
    const count = Math.round(far / 2.1)
    for (let m = 0; m < count; m++, n++) {
      const [t, aside] = [(m + chance(n)) / count, (chance(n + 500) + chance(n + 900) - 1) * wide * 0.95]
      const [x, y] = [ax + ((dx * t - (dy / far) * aside) / across), ay + dy * t + (dx / far) * aside]
      const room = Math.min(...open.map(([px, py]) => Math.hypot((px - x) * across, py - y)))
      if (room < 5.5) continue
      // More or less along the range, and lower the closer to a pass.
      const turn = Math.atan2(dy, dx) + (chance(n + 1300) - 0.5) * 1.5
      const size = 1.5 + chance(n + 1700) * 1.5
      peaks.push({ x, y, high: (0.35 + chance(n + 2100) * 0.65) * step(4, 10, room) * (1 - Math.abs(aside) / wide / 2.4), long: size * (1.2 + chance(n + 2500) * 0.9), short: size, east: Math.cos(turn), south: Math.sin(turn) })
    }
  }
  made.set(line, peaks)
  return peaks
}

/** How high the ranges are at a place, in the map's own units. */
export function rangesAt(x: number, y: number, width: number, height: number): number {
  let most = 0
  const across = Math.cos(Math.PI / 2 - (y / height) * Math.PI)
  for (const { line, wide, high, passes } of RANGES) {
    let nearest = Infinity
    for (let n = 1; n < line.length; n++) {
      const [[lat, lon], [lat2, lon2]] = [line[n - 1], line[n]]
      const [ax, ay] = [(((lon + 180) / 360) * width - x) * across, ((90 - lat) / 180) * height - y]
      const [bx, by] = [(((lon2 + 180) / 360) * width - x) * across, ((90 - lat2) / 180) * height - y]
      const [dx, dy] = [bx - ax, by - ay]
      const t = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
      nearest = Math.min(nearest, Math.hypot(ax + dx * t, ay + dy * t))
    }
    if (nearest > wide * 2) continue
    if (passes) {
      // Low hills, with the peaks standing on those. Where peaks are close together they make a ridge.
      let sum = 0
      for (const peak of peaksOf(line, wide, passes, width, height)) {
        const [dx, dy] = [(x - peak.x) * across, y - peak.y]
        const [along, aside] = [(dx * peak.east + dy * peak.south) / peak.long, (dy * peak.east - dx * peak.south) / peak.short]
        const far = along * along + aside * aside
        if (far < 7) sum += (peak.high * Math.exp(-far)) ** 3
      }
      const hills = step(1.1, 0.3, nearest / wide) * (2 + bump(x / 6, y / 6, 2.5) * 1.5)
      most = Math.max(most, hills + high * Math.cbrt(sum))
      continue
    }
    // Wider and narrower, higher and lower: not a wall.
    const here = nearest + bump(x / 11, y / 11, 2.5) * wide * 0.5 + bump(x / 4.5, y / 4.5, 6.5) * wide * 0.2
    most = Math.max(most, high * step(wide, wide * 0.1, here) * (0.85 + bump(x / 14, y / 14, 8.5) * 0.45))
  }
  return most
}

export interface Relief {
  /** How much higher or lower than the map says, in its own units. */
  rise: number
  /** How far down in a chasm: from 0 to 1. */
  scar: number
  /** The face of a cliff: from 0 to 1. */
  cliff: number
}
const FLAT: Relief = { rise: 0, scar: 0, cliff: 0 }
const step = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** The parts of the Highlands, each for how much it's there, from 0 to 1. What they look like is in paint.ts. */
export interface Highland {
  scars: number
  peaks: number
  ridges: number
  pines: number
  cliffs: number
  glens: number
}

// Directions in the Highlands, from their middle: along its ridges, and across them.
const [LAT, LON, TURN] = [(20 * Math.PI) / 180, (52 * Math.PI) / 180, 0.6]
const EAST = [-Math.sin(LON), Math.cos(LON), 0]
const NORTH = [-Math.sin(LAT) * Math.cos(LON), -Math.sin(LAT) * Math.sin(LON), Math.cos(LAT)]
const [ALONG, ACROSS] = [EAST.map((part, n) => part * Math.cos(TURN) + NORTH[n] * Math.sin(TURN)), EAST.map((part, n) => NORTH[n] * Math.cos(TURN) - part * Math.sin(TURN))]

/** How much of a plain it is, rather than mountains: from 0 to 1. `h`: its height on the map, `range`: how much of that is a mountain range. */
export const plainShare = (h: number, range: number, highland: number) => (1 - highland) * (1 - step(1, 9, range)) * (1 - step(19, 34, h))

/**
 * The land with its hills. Mountains and the Highlands are rough. Plains and forests have long, slow hills, about 15 km
 * from one to the next: anything shorter would be a wall along every river, since those don't go over it but through it.
 * `bumps`: from about −1 to 1, with that many sizes of them.
 */
export function withHills(h: number, range: number, highland: number, bumps: (octaves: number, frequency: number) => number, octaves: number): number {
  const plain = plainShare(h, range, highland)
  const all = bumps(octaves, 45)
  const rough = plain < 1 ? all * (1.2 + Math.max(0, h) * 0.42 * (1 - highland * 0.75)) : 0
  const slow = plain > 0 ? bumps(2, 36) * (0.6 + Math.max(0, h) * 0.075) + all * (0.12 + Math.max(0, h) * 0.012) : 0
  return h + rough * (1 - plain) + slow * plain
}

/**
 * Mountains, on a point of the globe (1 from its middle). `h`: how high the map says it is, from 0 at the sea. `range`: how
 * much of that is one of the ranges above. `highland`: which part of the Highlands it is, if any.
 */
export function reliefAt(x: number, y: number, z: number, h: number, range: number, highland: Highland | null, octaves: number): Relief {
  const high = highland ? highland.scars + highland.peaks + highland.ridges + highland.pines + highland.cliffs + highland.glens : 0
  const belt = step(0.14, 0.4, bumpsAt(x + 5, y, z, 2, 7)) * 0.2 * step(3, 12, h)
  const mountains = Math.max(belt, step(21, 37, h) * 0.75, step(1, 15, range)) * (1 - high)
  if (mountains < 0.01 && high < 0.01) return FLAT
  // Bent, so the ranges aren't all alike.
  const [wx, wy, wz] = [x + bumpsAt(x, y + 3, z, 4, 22) * 0.03, y + bumpsAt(x, y, z + 7, 4, 22) * 0.03, z + bumpsAt(x + 9, y, z, 4, 22) * 0.03]
  let [ridge, size, frequency, weight] = [0, 0.4, 24, 1]
  for (let n = 0; n < octaves; n++) {
    // Sharp where the bumps go through 0. What's on a ridge is rougher than what's in a valley.
    const sharp = (1 - Math.min(1, Math.abs(bump(wx * frequency + n * 13, wy * frequency, wz * frequency)) * 1.5)) ** 2 * weight
    ridge += sharp * size
    weight = Math.min(1, sharp * 1.6 + 0.35)
    size *= 0.6
    frequency *= 2.07
  }
  let rise = mountains * (ridge - 0.27) * 19
  if (!highland || high < 0.01) return { rise, scar: 0, cliff: 0 }

  const { scars, peaks, ridges, pines, cliffs, glens } = highland
  // Most of it is these same mountains, but as high as each part has them.
  rise += (ridge - 0.27) * (scars * 8 + pines * 19 + glens * 13 + cliffs * 3) + (ridge - 0.2) * peaks * 31 - glens * 2 + peaks * 2
  // They begin with a step up from the lower land around them.
  rise += 5 * step(0.38, 0.58, high) * (1 - step(0.6, 1, high) * 0.5)
  let [scar, cliff] = [0, step(0.4, 0.46, high) * step(0.55, 0.49, high) * step(-0.15, 0.2, bumpsAt(x, y + 50, z, 3, 30)) * 0.55]
  if (ridges > 0.01) {
    // Long, sharp crests, side by side.
    const [s, t] = [x * ALONG[0] + y * ALONG[1] + z * ALONG[2], x * ACROSS[0] + y * ACROSS[1] + z * ACROSS[2]]
    const bend = bumpsAt(x, y + 40, z, 4, 11) * 0.055
    const crest = (f: number, seed: number) => (1 - Math.min(1, Math.abs(bump(s * f * 0.16 + seed, (t + bend) * f, seed)) * 1.7)) ** 2
    rise += ridges * ((crest(52, 3.5) * 0.65 + crest(118, 8.5) * 0.35) * 21 - 6 + (ridge - 0.27) * 6)
  }
  if (cliffs > 0.01) {
    // Flat steps, with a steep drop from each to the next.
    const steps = 3.4 + bumpsAt(wx, wy, wz + 13, 4, 9) * 5
    const part = steps - Math.floor(steps)
    rise += cliffs * ((Math.floor(steps) + step(0.8, 1, part)) * 7.5 - 24)
    cliff = Math.max(cliff, step(0.74, 0.84, part) * step(0, 0.3, cliffs))
  }
  // Wide in one place and narrow in the next, with thinner ones coming off them. Mostly in one part, with a few in others.
  const reach = Math.min(1, scars * 1.4 + (cliffs + pines + ridges) * 0.25)
  if (reach > 0.02) {
    const wide = (0.4 + 1.5 * step(-0.3, 0.35, bumpsAt(x, y + 31, z, 3, 26))) * reach
    const crack = (line: number, open: number, width: number) => (1 - step(0.3 * width, width, Math.abs(line))) * open
    // The main ones are long, and run more or less side by side.
    const [s, t] = [wx * ALONG[0] + wy * ALONG[1] + wz * ALONG[2], wx * ACROSS[0] + wy * ACROSS[1] + wz * ACROSS[2]]
    const main = crack(bumpsAt(s * 0.22, t + bumpsAt(x, y + 60, z, 3, 16) * 0.03, 4, 2, 13), step(-0.34, -0.2, bumpsAt(x + 21, y, z, 2, 12)), 0.075 * wide)
    const side = crack(bumpsAt(wx + 17, wy, wz, 5, 17), step(-0.05, 0.1, bumpsAt(x + 21, y, z, 2, 9)), 0.03 * wide * Math.min(1, scars * 1.5))
    scar = Math.max(main, side * 0.75) * step(0.4, 0.8, high)
  }
  return { rise: rise * (1 - scar * 0.7) - scar * 15, scar, cliff }
}
