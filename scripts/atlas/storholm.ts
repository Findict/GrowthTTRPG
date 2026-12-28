// Storholm, where the Sword River begins: a city in a cleft in the side of a mountain, on five terraces with rugged cliffs on
// both sides. The river springs from the rock at the back and goes down through the city, in falls from each terrace to the
// next. It parts around an island and for the mills, and all of it comes together again in the lake at the foot.
//
// What's on a lower terrace is always in front of what's on a higher one, so it's drawn from the top one down (inOrder).

import type { Builder } from './city.ts'
import { block, createRoom, pointAt, ROOFS, TIMBER, toPath } from './nord.ts'
import { bump, hex, mix, smooth, type Color } from './paint.ts'
import { circle, sidesOf, strip, type Point } from './shapes.ts'

/** The terraces, from the lake up: how many metres above it they are, how far south their front is in the middle, and how it bends and slants. */
const TERRACES = [
  { high: 12, front: 455, bend: 128, middle: 0, slant: 0 },
  { high: 70, front: 262, bend: 58, middle: 0, slant: -0.09 },
  { high: 132, front: 44, bend: 34, middle: 26, slant: 0.1 },
  { high: 196, front: -118, bend: 40, middle: 76, slant: -0.12 },
  { high: 264, front: -308, bend: 30, middle: 104, slant: 0.07 },
]
const TOP = TERRACES.length - 1
/** The rock at the back of the top one, and how high the river springs from it. */
const BACK = { front: -474, bend: -72, middle: 120, slant: -0.05 }
const SPRING = 84
/** The cliffs on both sides: how far south, how far west and east they begin there, and how high they are. From south to north. */
const SIDES = [
  { south: 520, west: -800, east: 640, high: 0 },
  { south: 430, west: -650, east: 600, high: 30 },
  { south: 330, west: -600, east: 575, high: 74 },
  { south: 245, west: -520, east: 492, high: 150 },
  { south: 120, west: -392, east: 446, high: 215 },
  { south: 0, west: -424, east: 505, high: 262 },
  { south: -130, west: -292, east: 462, high: 325 },
  { south: -300, west: -176, east: 388, high: 405 },
  { south: -470, west: -56, east: 304, high: 480 },
]
/** How far the front of a terrace leans back, from its foot to its edge. */
const LEAN = 9
/** Where the road comes in: how far east, on the front of the lowest terrace. */
const GATE = -548

const STONE = ['#a8a59c', '#b5b1a6', '#9b978d'].map(hex)
const PALE = hex('#d5d3ca')
const CLIFF = ['#8d867d', '#7f786f', '#99917f', '#746d66'].map(hex)
const MOSS = hex('#75814f')
const PAVED = hex('#a89f8c')
const STREET = hex('#c4baa2')
const TURF = hex('#8a9a5b')
const WATER = hex('#5f9ab8')
const BRIGHT = hex('#a9d0dd')
const FOAM = hex('#eef5f6')
const STEEL = hex('#7d93a3')
const GOLD = hex('#dcb85c')
const DARK: Color = [40, 42, 42]
const CLOTH = ['#b5493d', '#d9b04c', '#4f7a9a', '#e4dcc6', '#6f8f58', '#a2653a'].map(hex)

// ---------- The shape of the mountain ----------

/** Something about the cliffs on both sides, as far south as this. */
function sideAt(y: number, part: 'west' | 'east' | 'high'): number {
  const n = Math.min(SIDES.length - 1, Math.max(1, SIDES.findIndex(({ south }) => south <= y)))
  const [a, b] = [SIDES[n - 1], SIDES[n]]
  const t = Math.min(1, Math.max(0, (a.south - y) / (a.south - b.south)))
  return a[part] + (b[part] - a[part]) * t
}
const ragged = (y: number, key: number) => bump(y / 85, key, 1.5) * 30 + bump(y / 31, key, 5.5) * 12
export const west = (y: number) => sideAt(y, 'west') + ragged(y, 3.5)
export const east = (y: number) => sideAt(y, 'east') + ragged(y, 9.5)
/** How far south the foot of a terrace's front is, or that of the rock at the back. */
export function front(level: number, x: number): number {
  const { front, bend, middle, slant } = TERRACES[level] ?? BACK
  const half = Math.max(210, 560 - level * 82)
  return front + slant * (x - middle) - bend * ((x - middle) / half) ** 2 + bump(x / 170, level * 3.7 + 0.5, 2.5) * 38 + bump(x / 48, level * 5.3 + 0.5, 7.5) * 8
}

/** How much higher the land is than the map has it, in metres: the mountain that the city is in. */
export function raiseStorholm(x: number, y: number): number {
  // Steep in the west and the south, where the valley is. In the northeast it runs into the higher mountains.
  const away = Math.hypot((x - 120) / (x < 120 ? 1900 : 3300), (y + 900) / (y > -900 ? 1500 : 3300))
  if (away >= 1) return 0
  return Math.max(0, 480 * smooth(1, 0.05, away) * (1 + bump(x / 420, y / 420, 3.5) * 0.3 + bump(x / 170, y / 170, 8.5) * 0.12 + bump(x / 70 + y / 160, y / 70, 4.5) * 0.05 + bump(x / 28, y / 28 + x / 60, 1.5) * 0.025))
}

/** The lake at its foot: how far a place is from fresh water, when it was this far. In metres. */
export function reshapeStorholm(x: number, y: number, sea: number, fresh: number): [number, number] {
  if (Math.hypot(x, y) > 1500) return [sea, fresh]
  // On the map the river begins in the middle of the city. Here only what's below the lake is left of it.
  const isBelow = x < -455 && y > 395
  const away = isBelow ? fresh : 400
  const quay = front(0, x)
  const angle = Math.atan2((y - 480) * 1.7, x + 10)
  const shore = 575 + bump(Math.cos(angle) * 1.6, Math.sin(angle) * 1.6, 4.5) * 75
  const left = shore - Math.hypot(x + 10, (y - 480) * 1.7) + bump(x / 60, y / 60, 6.5) * 30 + bump(x / 17, y / 17, 2.5) * 5
  const wet = Math.min(y - quay + 0.5, left, Math.hypot(x - GATE, y - 330) - 96 + bump(x / 30, y / 30, 3.5) * 10)
  return [sea, wet > 0 ? Math.min(-wet, away) : Math.min(away, Math.max(1, -wet))]
}

// ---------- The city ----------

interface Stream {
  line: Point[]
  wide: number
}

export function buildStorholm(builder: Builder) {
  const { R, key, random, pick, dryAt, isDry, isCleared, roads, field, house, box, tower, tree, ship, stand, up, lit, facing, inOrder } = builder
  type Draw = ReturnType<typeof stand>
  const free = createRoom()
  /** Where there's no forest: down by the lake. */
  const clearing = { key, size: R * 1.4, along: [1, 0] as Point, square: false, at: [-370, 730] as Point }

  /** The edge of a terrace, `inwards` from it. */
  const edge = (level: number, x: number, inwards = 0): Point => [x, front(level, x) - LEAN - inwards]
  /** At the back of a terrace, this far from the rock. */
  const foot = (level: number, x: number, away = 0): Point => [x, front(level + 1, x) + away]
  /** On a terrace: 0 is at the edge, 1 at the back. */
  const on = (level: number, x: number, part: number): Point => [x, edge(level, x)[1] * (1 - part) + foot(level, x)[1] * part]
  const isOn = (level: number, [x, y]: Point, margin: number) => y < edge(level, x)[1] - margin && y > foot(level, x)[1] + margin && x > west(y) + margin && x < east(y) - margin
  /** How far a terrace goes to the west and the east, at that part of it. */
  function ends(level: number, part: number, margin: number): [number, number] {
    let [from, to] = [40, 40]
    while (from > -900 && from > west(on(level, from, part)[1]) + margin) from -= 4
    while (to < 900 && to < east(on(level, to, part)[1]) - margin) to += 4
    return [from, to]
  }
  function along(level: number, part: number, margin: number, step = 14): Point[] {
    const [from, to] = ends(level, part, margin)
    const count = Math.max(1, Math.round((to - from) / step))
    return Array.from({ length: count + 1 }, (_, n) => {
      const x = from + ((to - from) * n) / count
      return on(level, x, part + bump(x / 110, level * 7.1, part * 9) * 0.07)
    })
  }
  /** A line without sharp corners. */
  const smoothed = (line: Point[]) => {
    for (let n = 0; n < 3; n++) line = [line[0], ...line.slice(1).flatMap(([x, y], i): Point[] => [[line[i][0] * 0.75 + x * 0.25, line[i][1] * 0.75 + y * 0.25], [line[i][0] * 0.25 + x * 0.75, line[i][1] * 0.25 + y * 0.75]]), line[line.length - 1]]
    return line
  }

  // ---------- Where the water goes ----------

  /** Every fall: from which terrace (one above the top: the spring), where, how wide, and from how high if that's not its edge. */
  const falls = [
    { level: TOP + 1, x: 138, wide: 17 },
    { level: 4, x: 92, wide: 17 },
    { level: 3, x: -28, wide: 10 },
    { level: 3, x: 204, wide: 9 },
    { level: 2, x: 34, wide: 21 },
    { level: 1, x: -62, wide: 19 },
    { level: 1, x: -322, wide: 7 },
    { level: 0, x: -105, wide: 20 },
    { level: 0, x: -286, wide: 8 },
  ]
  const POOL = 17
  const mill = on(1, -26, 0.6)
  const joined = on(2, 52, 0.4)
  /** Two brooks come down the cliffs, and end up in the river. */
  const brooks = [
    { level: 2, at: [west(-88) + 6, -88] as Point, from: 236 },
    { level: 1, at: [east(112) - 17, 112] as Point, from: 168 },
  ]
  /** On each terrace: from where the water lands to where it falls on. The widths add up, all the way down. */
  const streams: Stream[][] = [
    [
      { line: smoothed([foot(0, -62, POOL), on(0, -48, 0.6), on(0, -118, 0.3), edge(0, -105, -2)]), wide: 21 },
      { line: smoothed([foot(0, -322, 9), on(0, -338, 0.55), on(0, -280, 0.35), edge(0, -286, -2)]), wide: 7 },
    ],
    [
      { line: smoothed([foot(1, 34, POOL), on(1, 38, 0.76), on(1, -20, 0.6), on(1, -84, 0.32), edge(1, -62, -2)]), wide: 21 },
      { line: smoothed([mill, on(1, -110, 0.5), on(1, -205, 0.62), on(1, -312, 0.55), on(1, -340, 0.25), edge(1, -322, -2)]), wide: 6.5 },
      { line: smoothed([brooks[1].at, on(1, 390, 0.62), on(1, 330, 0.5), on(1, 235, 0.62), on(1, 130, 0.5), on(1, 60, 0.56), on(1, -46, 0.47)]), wide: 5 },
    ],
    [
      { line: smoothed([foot(2, -28, POOL), on(2, -46, 0.72), on(2, -2, 0.5), joined, edge(2, 34, -2)]), wide: 11 },
      { line: smoothed([foot(2, 204, POOL), on(2, 214, 0.74), on(2, 130, 0.56), joined]), wide: 10 },
      { line: smoothed([joined, on(2, 50, 0.2), edge(2, 34, -2)]), wide: 22 },
      { line: smoothed([brooks[0].at, on(2, -300, 0.5), on(2, -232, 0.62), on(2, -150, 0.5), on(2, -80, 0.62), on(2, -30, 0.62)]), wide: 5 },
    ],
    [
      { line: smoothed([foot(3, 92, POOL), on(3, 86, 0.78), on(3, 20, 0.74), on(3, -44, 0.55), on(3, -40, 0.25), edge(3, -28, -2)]), wide: 10.5 },
      { line: smoothed([foot(3, 92, POOL), on(3, 100, 0.78), on(3, 172, 0.7), on(3, 222, 0.5), on(3, 214, 0.22), edge(3, 204, -2)]), wide: 9.5 },
    ],
    [{ line: smoothed([foot(4, 138, POOL), on(4, 156, 0.62), on(4, 96, 0.36), edge(4, 92, -2)]), wide: 18 }],
  ]
  /** How far a place is from the edge of the water. */
  const fromWater = (level: number, spot: Point) =>
    Math.min(...streams[level].map(({ line, wide }) => toPath([line], spot).away - wide / 2), ...falls.filter((fall) => fall.level === level + 1).map(({ x, wide }) => Math.hypot(foot(level, x, POOL)[0] - spot[0], foot(level, x, POOL)[1] - spot[1]) - wide * 0.95))

  // ---------- Streets ----------

  /** The ways up to each terrace, along the front of it: a wide ramp for carts, or stairs. `x`: from the foot to the top. */
  const ways = [
    { level: 1, x: [96, 392], wide: 11, isRamp: true },
    { level: 2, x: [-66, -352], wide: 11, isRamp: true },
    { level: 1, x: [-120, -238], wide: 7, isRamp: false },
    { level: 2, x: [112, 236], wide: 7, isRamp: false },
    { level: 3, x: [262, 392], wide: 8, isRamp: false },
    { level: 3, x: [-82, -214], wide: 8, isRamp: false },
    { level: 4, x: [26, -98], wide: 8, isRamp: false },
    { level: 4, x: [168, 290], wide: 7, isRamp: false },
  ]
  const MAIN = 0.34
  const mains = TERRACES.map((_, level) => along(level, MAIN, 12))
  mains[0].unshift(edge(0, GATE, 4))
  const lanes = TERRACES.map((_, level) => (level === TOP ? [] : along(level, 0.76, 12)))
  /** From the front to the back, and at both ends of every way up. */
  const alleys = TERRACES.map((_, level) => {
    const found: Point[][] = []
    const add = (x: number, from: number, to: number, bend: number) => found.push([on(level, x, from), on(level, x + bend, (from + to) / 2), on(level, x + bend * 0.4, to)])
    for (const way of ways) {
      if (way.level === level + 1) add(way.x[0], MAIN, 0.95, 0)
      if (way.level === level) add(way.x[1], 0.02, MAIN, 0)
    }
    if (level === TOP) return found
    const [from, to] = ends(level, 0.3, 30)
    for (let x = from + 30; x < to; x += 62 + random() * 60) add(x, 0.03, random() < 0.75 ? 0.95 : 0.76, (random() - 0.5) * 34)
    return found.filter((line, n) => n < 4 && level < 3 ? true : line.every((spot) => fromWater(level, spot) > 7 && isOn(level, spot, 2)))
  })
  /** Squares: the markets, and what's around the temple and the tower. */
  const squares: { level: number; at: Point; radius: number; isMarket: boolean }[] = [
    { level: 0, at: on(0, -420, 0.4), radius: 34, isMarket: true },
    { level: 0, at: on(0, 88, 0.42), radius: 40, isMarket: true },
    { level: 1, at: on(1, -178, 0.32), radius: 27, isMarket: true },
    { level: 2, at: on(2, 292, 0.4), radius: 36, isMarket: true },
    { level: 2, at: on(2, -176, 0.34), radius: 25, isMarket: true },
    { level: 3, at: on(3, 88, 0.36), radius: 42, isMarket: false },
  ]
  const heart = on(TOP, 6, 0.62)

  // ---------- Rock ----------

  /**
   * A rough cliff. `line`: along its foot. `low` and `high`: from how high to how high it goes there. `back`: which way it
   * leans, and `lean`: how far. Made of small triangles, each as light as it's turned towards the sun.
   */
  function cliff(draw: Draw, line: Point[], low: (n: number) => number, high: (n: number) => number, back: (n: number) => Point, lean: (n: number) => number, rough: number) {
    const rows = Math.max(2, Math.round(Math.max(...line.map((_, n) => high(n) - low(n))) / 6.5))
    type Corner = [number, number, number]
    const corners = line.map(([x, y], n) => {
      const [dx, dy] = back(n)
      return Array.from({ length: rows + 1 }, (_, row): Corner => {
        const part = row / rows
        const isEnd = row === 0 || row === rows
        // Steps and ribs: not the same slope all the way.
        const steps = part + (isEnd ? 0 : bump(x / 70 + y / 90, part * 5, 2.5) * 0.3)
        const out = lean(n) * steps + (isEnd ? 0 : (bump(x / 34 + y / 60, y / 34 + row * 0.22, 6.5) * 1.2 + bump(x / 13, y / 13 + row * 0.6, 1.5) * 0.55) * rough)
        return [x + dx * out, y + dy * out, low(n) + (high(n) - low(n)) * (isEnd ? part : part + (bump(x / 19, y / 19, row * 1.7) * 0.6) / rows)]
      })
    })
    const at = ([x, y, z]: Corner) => up([x, y], z)
    const faces: { corners: Corner[]; south: number }[] = []
    for (let n = 1; n < corners.length; n++) {
      const [a, b] = [corners[n - 1], corners[n]]
      // Something behind all of them, or there would be thin gaps.
      draw([at(a[0]), at(b[0]), at(b[rows]), at(a[rows])], CLIFF[3])
      for (let row = 0; row < rows; row++) {
        for (const face of (n + row) % 2 ? [[a[row], b[row], b[row + 1]], [a[row], b[row + 1], a[row + 1]]] : [[a[row], b[row], a[row + 1]], [b[row], b[row + 1], a[row + 1]]]) faces.push({ corners: face, south: face.reduce((sum, [, y]) => sum + y, 0) })
      }
    }
    for (const { corners: [a, b, c] } of faces.sort((a, b) => a.south - b.south)) {
      const [u, v] = [b, c].map((corner) => corner.map((part, i) => part - a[i]))
      const across = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      // Out of the rock is up, or away from where it leans.
      const long = (Math.hypot(...across) || 1) * (across[1] * 0.8 + across[2] < 0 ? -1 : 1)
      const [nx, ny, nz] = across.map((part) => part / long)
      const light = 0.74 + (nx * -0.55 + ny * -0.2 + nz * 0.62) * 0.62
      const [mx, my, mz] = [0, 1, 2].map((i) => (a[i] + b[i] + c[i]) / 3)
      // In layers, that aren't quite flat.
      const layer = Math.floor(((mz + bump(mx / 130, my / 130, 4.5) * 40) / 17) % 4 + 4) % 4
      const color = mix(mix(CLIFF[layer], CLIFF[0], 0.45), MOSS, Math.min(0.85, smooth(0.5, 0.9, nz) * 0.7 + smooth(0.1, 0.6, bump(mx / 38, my / 38, mz / 30)) * 0.4))
      draw([at(a), at(b), at(c)], lit(color, light + (random() - 0.5) * 0.06))
    }
  }

  // ---------- Water ----------

  /** White water, from one height to another. */
  function fall(draw: Draw, [x, y]: Point, lean: number, wide: number, from: number, to: number) {
    const side = (part: number, share: number, more = 0): Point => up([x + (part * (wide + share * wide * 0.16)) / 2, y - lean * (1 - share) + more], to + (from - to) * (1 - share))
    // The wet rock next to it.
    draw([side(-1.35, 0), side(1.35, 0), side(1.5, 1), side(-1.5, 1)], DARK, 0.35)
    draw([side(-1, 0), side(1, 0), side(1, 1), side(-1, 1)], mix(BRIGHT, FOAM, 0.5))
    const count = Math.round(5 + wide * 0.7)
    for (let n = 0; n < count; n++) {
      const [left, broad] = [random() * 1.8 - 0.95, 0.08 + random() * 0.2]
      const [top, bottom] = [random() * 0.45, 0.6 + random() * 0.4]
      const right = Math.min(0.98, left + broad)
      draw([side(left, top), side(right, top), side(right, bottom), side(left, bottom)], random() < 0.6 ? FOAM : mix(WATER, BRIGHT, 0.5), 0.75)
    }
    for (let n = 0; n < count; n++) draw(circle(up([x + (random() - 0.5) * wide * 1.5, y + 2 + random() * wide * 0.6], to + random() * 7), wide * (0.14 + random() * 0.2), 10), FOAM, 0.24)
  }

  function water(draw: Draw, level: number) {
    const { high } = TERRACES[level]
    const flatten = (shape: Point[]) => shape.map((spot) => up(spot, high))
    const pools = falls.filter((fall) => fall.level === level + 1).map(({ x, wide }) => ({ at: foot(level, x, Math.min(POOL, wide * 0.7 + 3)), radius: wide * 0.85 }))
    // Quays along all of it first: where two streams meet there's nothing in between.
    for (const { line, wide } of streams[level]) for (let n = 1; n < line.length; n++) draw(flatten(strip(line[n - 1], line[n], wide + 5)), lit(PALE, 0.93))
    for (const { line, wide } of streams[level]) for (const spot of line.slice(1, -1)) draw(flatten(circle(spot, wide / 2 + 2.5)), lit(PALE, 0.93))
    for (const { at, radius } of pools) draw(flatten(circle(at, radius + 3.5, 20)), lit(PALE, 0.98))
    for (const { line, wide } of streams[level]) for (let n = 1; n < line.length; n++) draw(flatten(strip(line[n - 1], line[n], wide)), WATER)
    for (const { line, wide } of streams[level]) for (const spot of line.slice(1, -1)) draw(flatten(circle(spot, wide / 2)), WATER)
    for (const { at, radius } of pools) {
      draw(flatten(circle(at, radius, 20)), WATER)
      draw(flatten(circle([at[0], at[1] - radius * 0.25], radius * 0.62, 16)), BRIGHT, 0.55)
    }
    // Which way it goes.
    for (const { line, wide } of streams[level]) {
      for (let n = 0; n + 3 < line.length; n += 2) {
        const aside = (random() - 0.5) * wide * 0.6
        const [a, b] = [line[n], line[n + 2]]
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        const way: Point = [(b[0] - a[0]) / long, (b[1] - a[1]) / long]
        draw(flatten(strip(pointAt(a, way, 0, aside), pointAt(b, way, 0, aside), Math.min(1.3, wide * 0.12))), BRIGHT, 0.7)
      }
    }
  }

  // ---------- What stands on it ----------

  const home = (spot: Point, turned: Point, from = 0, fine = 0) => {
    const [long, deep] = [8 + random() * 5 + fine * 4, 6 + random() * 2 + fine * 2]
    const isStone = random() < 0.25 + fine * 0.5
    house(
      block(spot, turned, long, deep),
      { high: from + 4 + random() * 4.5 + fine * 2, roof: 5 + random() * 2 + fine, wall: isStone ? pick(STONE) : pick(TIMBER), tiles: random() < 0.6 ? pick(ROOFS.slice(3)) : pick(ROOFS), along: turned, timber: !isStone && random() < 0.6, chimney: random() < 0.5 },
      from,
    )
  }
  /** A stall with a cloth over it. */
  function stall(at: Point, from: number) {
    const draw = stand(at[1])
    const color = pick(CLOTH)
    const [x, y] = at
    draw([up([x - 2.4, y + 1.6], from), up([x + 2.4, y + 1.6], from), up([x + 2.4, y + 1.6], from + 1.6), up([x - 2.4, y + 1.6], from + 1.6)], [120, 92, 64])
    draw([up([x - 2.7, y - 1.7], from + 3.3), up([x + 2.7, y - 1.7], from + 3.3), up([x + 2.7, y + 2], from + 2.4), up([x - 2.7, y + 2], from + 2.4)], color)
    for (const aside of [-1.4, 0.7]) draw([up([x + aside, y - 1.7], from + 3.3), up([x + aside + 0.9, y - 1.7], from + 3.3), up([x + aside + 0.9, y + 2], from + 2.4), up([x + aside, y + 2], from + 2.4)], FOAM, 0.6, 2)
  }
  /** People, as small as they are from up here. */
  function people(line: Point[], from: number, wide: number, apart: number) {
    for (let n = 1; n < line.length; n++) {
      const [a, b] = [line[n - 1], line[n]]
      const long = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (!long) continue
      const way: Point = [(b[0] - a[0]) / long, (b[1] - a[1]) / long]
      for (let at = random() * apart; at < long; at += apart * (0.4 + random() * 1.2)) {
        const spot = pointAt(a, way, at, (random() - 0.5) * wide)
        const draw = stand(spot[1])
        draw(circle(up(spot, from + 0.8), 0.75, 6), random() < 0.5 ? pick(CLOTH) : [74, 62, 54], 0.95, 2)
      }
    }
  }

  /** A way up along the rock, to this terrace. */
  function climb({ level, x: [begin, end], wide, isRamp }: (typeof ways)[number]) {
    const [from, to] = [TERRACES[level - 1].high, TERRACES[level].high]
    const PARTS = isRamp ? 40 : 30
    const spots = Array.from({ length: PARTS + 1 }, (_, n): Point => {
      const x = begin + ((end - begin) * n) / PARTS
      return [x, front(level, x) - 1]
    })
    const draw = stand(0)
    for (let n = 1; n <= PARTS; n++) {
      const [a, b] = [spots[n - 1], spots[n]]
      const high = [n - 1, n].map((part) => from + ((to - from) * (isRamp ? part : n)) / PARTS)
      const out = ([x, y]: Point): Point => [x, y + wide]
      const top = ([x, y]: Point): Point => [x, y - LEAN - 1]
      const further = b[0] + Math.sign(end - begin) * (n < PARTS ? 0.8 : 0)
      draw([up(out(a), from), up(out([further, b[1]]), from), up(out([further, b[1]]), high[1]), up(out(a), high[0])], lit(STONE[2], 0.8))
      draw([up(out(a), high[0]), up(out(b), high[1]), up(top(b), high[1]), up(top(a), high[0])], isRamp ? lit(STREET, 0.98) : lit(PALE, n % 2 ? 0.88 : 0.98))
      // A low wall along the drop, and arches under it where it's high enough.
      draw([up(out(a), high[0]), up(out(b), high[1]), up(out(b), high[1] + 1.4), up(out(a), high[0] + 1.4)], lit(STONE[1], 1.05))
      if (isRamp && n % 4 === 2 && high[0] - from > 13) {
        const [p, q] = [spots[n - 1], spots[Math.min(PARTS, n + 1)]].map(out)
        const tall = (high[0] - from) * 0.66
        const middle: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
        draw([up(p, from + 1), up(q, from + 1), up(q, from + tall * 0.8), up(middle, from + tall), up(p, from + tall * 0.8)], DARK, 0.5)
      }
    }
    if (isRamp) people(spots.map(([x, y], n): Point => [x, y - 0.8 * ((to - from) * n) / PARTS + wide / 2 - 3]), from, wide * 0.5, 9)
  }

  function ground(draw: Draw, level: number) {
    const { high } = TERRACES[level]
    const flatten = (shape: Point[]) => shape.map((spot) => up(spot, high))
    const [from, to] = [0, 1].map((n) => Math[n ? 'max' : 'min'](ends(level, 0.02, 0)[n], ends(level, 0.98, 0)[n]) + (n ? 14 : -14))
    const STEP = 11
    // A bit under the rock on both sides.
    for (let x = from; x < to; x += STEP) {
      const [a, b] = [x, x + STEP + 2.5]
      const within = (at: number): [Point, Point] => {
        let far = foot(level, at, -2)[1]
        const near = edge(level, at)[1]
        while (far < near && (at < west(far) - 16 || at > east(far) + 16)) far += 4
        return [[at, near], [at, Math.min(near, far)]]
      }
      const [[p, q], [r, s]] = [within(a), within(b)]
      draw(flatten([p, r, s, q]), level > 2 ? mix(PAVED, TURF, 0.3) : PAVED)
    }
    // Gardens and yards.
    for (let n = 0; n < 70; n++) {
      const spot = on(level, from + random() * (to - from), random())
      if (isOn(level, spot, 12)) draw(flatten(circle(spot, 6 + random() * 9, 9)), random() < 0.6 ? TURF : lit(PAVED, 0.92), 0.8)
    }
    const line = (points: Point[], wide: number, color: Color) => {
      for (let n = 1; n < points.length; n++) draw(flatten(strip(points[n - 1], points[n], wide)), color)
      for (const spot of points) draw(flatten(circle(spot, wide / 2, 10)), color)
    }
    for (const alley of alleys[level]) line(alley, 5, lit(STREET, 0.95))
    if (lanes[level].length) line(lanes[level], 6, lit(STREET, 0.97))
    line(mains[level], 10, STREET)
    for (const { level: there, at, radius } of squares) if (there === level) draw(flatten(circle(at, radius, 22)), lit(STREET, 1.04))
    water(draw, level)
    // Bridges, wherever a street crosses. As wide as the street.
    for (const [points, wide] of [[mains[level], 10], [lanes[level], 6.5], ...alleys[level].map((alley) => [alley, 5] as const)] as [Point[], number][]) {
      for (const { line, wide: broad } of streams[level]) {
        for (let n = 1; n < points.length; n++) {
          const [a, b] = [points[n - 1], points[n]]
          const parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5)
          for (let part = 0; part < parts; part++) {
            const [p, q] = [part, part + 1.3].map((t): Point => [a[0] + ((b[0] - a[0]) * t) / parts, a[1] + ((b[1] - a[1]) * t) / parts])
            if (toPath([line], p).away > broad / 2 + 2.5) continue
            draw(strip(p, q, wide).map((spot) => up(spot, high + 1.2)), hex('#d0c5aa'))
            for (const aside of [-1, 1]) {
              const way: Point = [(q[0] - p[0]) / Math.hypot(q[0] - p[0], q[1] - p[1]), (q[1] - p[1]) / Math.hypot(q[0] - p[0], q[1] - p[1])]
              draw(strip(pointAt(p, way, 0, (aside * wide) / 2), pointAt(q, way, 0, (aside * wide) / 2), 0.9).map((spot) => up(spot, high + 2)), lit(STONE[2], 0.8))
            }
          }
        }
      }
    }
  }

  /** The cliffs on both sides of a terrace, and trees and a few houses up on them. */
  function flanks(level: number) {
    const { high } = TERRACES[level]
    for (const side of [-1, 1]) {
      const edgeOf = side < 0 ? west : east
      const [near, far] = [level ? edge(level, ends(level, 0, 0)[side < 0 ? 0 : 1])[1] + 6 : side < 0 ? 318 : 450, foot(level, ends(level, 1, 0)[side < 0 ? 0 : 1])[1] - 14]
      const count = Math.max(3, Math.round((near - far) / 6))
      const line = Array.from({ length: count + 1 }, (_, n): Point => {
        const y = near + ((far - near) * n) / count
        return [edgeOf(y), y]
      })
      const lowest = (n: number) => (level || line[n][1] < front(0, line[n][0]) ? high - 2 : 0)
      const rim = (n: number) => Math.max(lowest(n) + 6, (level ? 1 : smooth(-2, 14, n)) * sideAt(line[n][1], 'high') + bump(line[n][1] / 60, side * 3.3, 8.5) * 30 + bump(line[n][1] / 22, side * 3.3, 2.5) * 13)
      const draw = stand(-1e4)
      // In the shade: the light comes from the northwest.
      if (side < 0) for (let n = 1; n < line.length; n++) draw([up(line[n - 1], high), up(line[n], high), up([line[n][0] + 34, line[n][1] + 26], high), up([line[n - 1][0] + 34, line[n - 1][1] + 26], high)], DARK, 0.26)
      cliff(draw, line, lowest, rim, () => [side * 0.82, -0.57], (n) => 46 * Math.min(1, (rim(n) - lowest(n)) / 90), 11)
      for (let n = 1; n < line.length; n += 1 + Math.floor(random() * 3)) {
        const out = 50 + random() * 26
        tree([line[n][0] + side * out * 0.82, line[n][1] - out * 0.57], 3 + random() * 2, rim(n))
      }
    }
  }

  function wall(level: number) {
    const { high } = TERRACES[level]
    const [from, to] = ends(level, 0, -4)
    const open = [
      ...falls.filter((fall) => fall.level === level).map(({ x, wide }) => ({ x, room: wide / 2 + 3 })),
      ...ways.filter((way) => way.level === level).map(({ x, wide }) => ({ x: x[1], room: wide * 0.9 })),
      ...(level ? [] : [{ x: GATE, room: 9 }]),
    ]
    const STEP = level ? 9 : 8
    for (let x = from, n = 0; x < to; x += STEP, n++) {
      if (open.some((gap) => Math.abs(x + STEP / 2 - gap.x) < gap.room + STEP / 2)) continue
      box(strip(edge(level, x, 1.5), edge(level, x + STEP, 1.5), level ? 2 : 3.2), high + (level ? 2.6 : 8), STONE[1], high)
      if (n % (level ? 16 : 11) === 5) tower(edge(level, x, 2), level ? 3.6 : 6.5, high + (level ? 9 : 18), STONE[0], STEEL, level ? 7 : 12, high)
    }
  }

  /** The houses of a terrace, in rows along its streets. */
  function homes(level: number) {
    const { high } = TERRACES[level]
    const room = createRoom()
    const streets = [...alleys[level]]
    const taken = squares.filter((square) => square.level === level)
    const found: { spot: Point; way: Point }[] = []
    const row = (part: number, aside: number) => {
      const [from, to] = ends(level, part, 10)
      for (let x = from + random() * 8; x < to; x += 11 + random() * 5) {
        const at = on(level, x, part + bump(x / 110, level * 7.1, part * 9) * 0.07)
        const next = on(level, x + 6, part + bump((x + 6) / 110, level * 7.1, part * 9) * 0.07)
        const spot: Point = [x, at[1] + aside + (random() - 0.5) * 2]
        if (!isOn(level, spot, 9) || random() < 0.05 + level * 0.03) continue
        if (toPath([mains[level]], spot).away < 9.5 || (lanes[level].length && toPath([lanes[level]], spot).away < 7.5) || toPath(streets, spot).away < 7) continue
        if (fromWater(level, spot) < 9 || taken.some(({ at, radius }) => Math.hypot(at[0] - spot[0], at[1] - spot[1]) < radius + 5)) continue
        // Not under the ways up, nor on the tower's hill.
        if (ways.some((way) => way.level === level + 1 && x > Math.min(...way.x) - 9 && x < Math.max(...way.x) + 9 && spot[1] < foot(level, x)[1] + way.wide + 8)) continue
        if (level === TOP && Math.hypot(spot[0] - heart[0], spot[1] - heart[1]) < 82) continue
        if (!room(spot, 6.3)) continue
        const long = Math.hypot(6, next[1] - at[1])
        const turned: Point = [6 / long, (next[1] - at[1]) / long]
        // Some with their short side to the street.
        found.push({ spot, way: random() < 0.22 ? [-turned[1], turned[0]] : turned })
      }
    }
    // First along the streets, then what's left in between.
    for (const aside of [11, -11]) row(MAIN, aside)
    if (level < TOP) for (const aside of [9.5, -9.5]) row(0.76, aside)
    for (let far = 24.5; far < 90; far += 13.5) for (const aside of [far, -far]) row(MAIN, aside)
    for (let far = 23; far < 60; far += 13.5) for (const aside of [far, -far]) if (level < TOP) row(0.76, aside)
    for (const { spot, way } of found) home(spot, way, high, level > 1 && random() < level * 0.16 ? 1 : 0)
    // Trees in what's still open.
    for (let n = 0; n < 160; n++) {
      const spot = on(level, -620 + random() * 1240, random())
      if (isOn(level, spot, 8) && toPath([mains[level], ...streets], spot).away > 8 && fromWater(level, spot) > 5 && !taken.some(({ at, radius }) => Math.hypot(at[0] - spot[0], at[1] - spot[1]) < radius) && room(spot, 3.5)) tree(spot, 2.6 + random() * 1.6, high)
    }
    for (const { at, radius, isMarket } of taken) {
      if (!isMarket) continue
      const stalls = createRoom()
      for (let n = 0; n < radius * 3; n++) {
        const [angle, far] = [random() * 2 * Math.PI, Math.sqrt(random()) * (radius - 5)]
        const spot: Point = [at[0] + Math.cos(angle) * far, at[1] + Math.sin(angle) * far]
        if (toPath([mains[level]], spot).away > 6 && fromWater(level, spot) > 5 && stalls(spot, 3.7)) stall(spot, high)
      }
      for (let n = 0; n < 5; n++) people([[at[0] - radius * 0.8, at[1] + (n - 2) * radius * 0.35], [at[0] + radius * 0.8, at[1] + (n - 2) * radius * 0.35]], high, 9, 5)
    }
    people(mains[level], high, 8, level < 3 ? 7 : 14)
    if (lanes[level].length) people(lanes[level], high, 4.5, 16)
  }

  /** What you'd ask the way to. */
  function landmarks(level: number) {
    const { high } = TERRACES[level]
    const hall = (at: Point, turned: Point, long: number, deep: number, tall: number, tiles = STEEL) => house(block(at, turned, long, deep), { high: high + tall, roof: deep * 0.62, wall: STONE[1], tiles, along: turned }, high)
    if (level === 1) {
      // Mills along their own water, with wheels in it.
      for (const x of [-128, -176, -226, -276]) {
        const at = toPath([streams[1][1].line], on(1, x, 0.56)).at
        const spot: Point = [at[0], at[1] - 12]
        house(block(spot, [1, 0], 19, 11), { high: high + 9, roof: 7, wall: pick(TIMBER), tiles: ROOFS[4], along: [1, 0], timber: true }, high)
        const draw = stand(at[1] + 8)
        const middle = up([at[0], at[1] - 4], high + 4)
        draw(circle(middle, 5.2, 14), [84, 62, 44])
        draw(circle(middle, 3.7, 14), [146, 128, 104])
        for (let n = 0; n < 4; n++) draw(strip([middle[0] + Math.cos((n * Math.PI) / 4) * 5, middle[1] + Math.sin((n * Math.PI) / 4) * 5], [middle[0] - Math.cos((n * Math.PI) / 4) * 5, middle[1] - Math.sin((n * Math.PI) / 4) * 5], 0.9), [84, 62, 44])
      }
    }
    if (level === 2) hall(on(2, 300, 0.7), [1, 0], 46, 18, 12, ROOFS[4])
    if (level === 3) {
      // The temple, on the island.
      const at = squares[5].at
      hall([at[0], at[1] - 3], [1, 0], 58, 20, 15)
      hall([at[0], at[1] + 4], [0, 1], 34, 15, 17)
      for (const aside of [-1, 1]) tower([at[0] + aside * 11, at[1] + 20], 4.6, high + 30, PALE, STEEL, 17, high)
      tower([at[0], at[1] - 3], 7.5, high + 42, PALE, STEEL, 24, high)
      for (let n = 0; n < 12; n++) tree([at[0] + Math.cos(n * 0.52) * 40, at[1] + Math.sin(n * 0.52) * 37], 3 + random(), high)
    }
  }

  // ---------- The tower ----------

  function citadel() {
    const RISE = 20
    const floor = TERRACES[TOP].high + RISE
    // On a rock of its own.
    const around = Array.from({ length: 37 }, (_, n): Point => {
      const angle = (n / 36) * Math.PI
      const far = 66 + bump(n / 4, 3.5, 7.5) * 9
      return [heart[0] + Math.cos(angle) * far, heart[1] + Math.sin(angle) * far * 0.72]
    })
    inOrder(5.6e5, () => {
      const draw = stand(0)
      cliff(draw, around, () => floor - RISE, () => floor, (n) => [-Math.cos((n / 36) * Math.PI), -Math.sin((n / 36) * Math.PI)], () => 7, 3)
      draw([...Array.from({ length: 30 }, (_, n): Point => [heart[0] + Math.cos((n / 15) * Math.PI) * 60, heart[1] + Math.sin((n / 15) * Math.PI) * 42])].map((spot) => up(spot, floor)), mix(PAVED, TURF, 0.35))
      draw(circle(up(heart, floor), 38, 24), STREET)
    })
    inOrder(5.7e5, () => {
      for (let n = 0; n < 9; n++) {
        const angle = Math.PI * (1.1 + n * 0.1)
        tree([heart[0] + Math.cos(angle) * 52, heart[1] + Math.sin(angle) * 36], 3.5 + random() * 1.5, floor)
      }
      for (const way of [-1, 1]) {
        tower([heart[0] + way * 29, heart[1] - 6], 8, floor + 58, PALE, STEEL, 26, floor)
        house(block([heart[0] + way * 45, heart[1] + 8], [0, 1], 26, 12), { high: floor + 9, roof: 9, wall: STONE[1], tiles: STEEL, along: [0, 1] }, floor)
      }
    })
    const stages: [number, number, number][] = [[31, 0, 22], [23, 22, 82], [17.5, 82, 138], [12.5, 138, 184]]
    stages.forEach(([radius, from, to], n) =>
      inOrder(5.8e5 + n * 5e3, () => {
        tower(heart, radius, floor + to, PALE, undefined, 0, floor + from)
        const draw = stand(1e3)
        // A ledge around the top, and narrow windows.
        for (const side of sidesOf(circle(heart, radius * 1.07, 28))) if (side.out[1] > 0) draw([up(side.from, floor + to - 3), up(side.to, floor + to - 3), up(side.to, floor + to), up(side.from, floor + to)], lit(STONE[1], 0.95 + 0.2 * facing(side.out)))
        for (let high = from + 8; high < to - 8; high += 13) {
          for (const aside of [-0.62, -0.22, 0.22, 0.62]) {
            const [x, y] = [heart[0] + aside * radius, heart[1] + Math.sqrt(1 - aside * aside) * radius]
            draw([up([x - 0.8, y], floor + high), up([x + 0.8, y], floor + high), up([x + 0.8, y], floor + high + 5), up([x - 0.8, y], floor + high + 5)], [52, 60, 70], 0.8)
          }
        }
      }),
    )
    inOrder(6.05e5, () => {
      tower(heart, 12, floor + 186, PALE, STEEL, 62, floor + 184)
      stand(1e3)(circle(up(heart, floor + 249), 2.6, 10), GOLD)
      for (const way of [-1, 1]) tower([heart[0] + way * 25, heart[1] + 18], 7, floor + 44, PALE, STEEL, 22, floor)
    })
  }

  // ---------- All of it, from the top down ----------

  const levelOrder = (level: number) => (TOP - level) * 10e5 + 1e5
  for (let level = TOP; level >= 0; level--) {
    const order = levelOrder(level)
    // The rock behind this terrace.
    inOrder(order, () => {
      const isBack = level === TOP
      const [from, to] = ends(level, 1, -26)
      const count = Math.round((to - from) / 7)
      const line = Array.from({ length: count + 1 }, (_, n): Point => foot(level, from + ((to - from) * n) / count))
      const { high } = TERRACES[level]
      const above = TERRACES[level + 1]?.high
      const draw = stand(0)
      cliff(draw, line, () => high - 2, (n) => above ?? SIDES[SIDES.length - 1].high + 6 + bump(line[n][0] / 60, 1.5, 8.5) * 34 + bump(line[n][0] / 21, 1.5, 2.5) * 13, () => [0, -1], () => (isBack ? 44 : LEAN), isBack ? 12 : 3.5)
      if (above) {
        // Built up with stone along the edge.
        for (let n = 1; n < line.length; n++) {
          const [a, b] = [line[n - 1], line[n]].map(([x, y]): Point => [x, y - LEAN])
          draw([up(a, above - 7), up(b, above - 7), up(b, above), up(a, above)], lit(STONE[1], 0.84 + random() * 0.06))
        }
      } else {
        const mouth = foot(TOP, falls[0].x)
        const at = up([mouth[0], mouth[1] - 12], high + SPRING)
        draw([[-15, 6], [15, 6], [15, -6], [9, -16], [-2, -19], [-11, -15], [-16, -5]].map(([x, y]): Point => [at[0] + x, at[1] + y]), DARK)
      }
      for (const { x, wide, level: from } of falls) if (from === level + 1) fall(draw, foot(level, x, 3), isBack ? 14 : LEAN + 4, wide, isBack ? high + SPRING : above, high)
    })
    inOrder(order + 1e5, () => ground(stand(0), level))
    inOrder(order + 2e5, () => {
      const draw = stand(0)
      // Shade under the rock.
      const [from, to] = ends(level, 1, 4)
      for (let x = from; x < to; x += 12) draw([foot(level, x), foot(level, x + 12), foot(level, x + 12, 13), foot(level, x, 13)].map((spot) => up(spot, TERRACES[level].high)), DARK, 0.2)
      flanks(level)
    })
    inOrder(order + 3e5, () => {
      const draw = stand(0)
      for (const { level: there, at, from } of brooks) {
        if (there !== level) continue
        // Out of a crack in the rock.
        draw(circle(up([at[0], at[1] - 18], from), 5, 9), DARK, 0.85)
        fall(draw, at, 18, 6, from, TERRACES[level].high)
        draw(circle(up(at, TERRACES[level].high), 7, 14), WATER)
        draw(circle(up(at, TERRACES[level].high), 4, 12), FOAM, 0.6)
      }
    })
    inOrder(order + 4e5, () => {
      for (const way of ways) if (way.level === level + 1) climb(way)
    })
    inOrder(order + (level === TOP ? 5.5e5 : 5e5), () => {
      if (level === TOP) return
      homes(level)
      landmarks(level)
    })
    if (level === TOP) {
      citadel()
      inOrder(order + 6e5, () => {
        homes(level)
        const { high } = TERRACES[level]
        for (const [x, part] of [[236, 0.72], [282, 0.4], [196, 0.3]]) house(block(on(TOP, x, part), [1, 0.1], 30, 13), { high: high + 10, roof: 9, wall: STONE[1], tiles: STEEL, along: [1, 0] }, high)
      })
    }
    inOrder(order + 8e5, () => wall(level))
  }

  // ---------- Down at the lake ----------

  inOrder(60e5, () => {
    const draw = stand(-1e4)
    // The quay, and the last falls into the lake.
    const { high } = TERRACES[0]
    const [from, to] = ends(0, 0, -6)
    for (let x = from; x < to; x += 10) {
      const [a, b] = [edge(0, x), edge(0, x + 10)]
      draw([up([a[0], a[1] + LEAN], 0), up([b[0], b[1] + LEAN], 0), up(b, high), up(a, high)], lit(STONE[2], 0.78 + random() * 0.08))
      draw([up([a[0], a[1] + LEAN], 0), up([b[0], b[1] + LEAN], 0), up([b[0], b[1] + LEAN], 2.5), up([a[0], a[1] + LEAN], 2.5)], DARK, 0.35)
    }
    for (const { level, x, wide } of falls) if (level === 0) fall(draw, [x, front(0, x) + 3], LEAN + 4, wide, high, 0)
    // The gate, with the road up to it.
    const gate = edge(0, GATE)
    const near = roads.flat()
    const arrival = near.reduce((near, spot) => (Math.hypot(spot[0] - gate[0], spot[1] - gate[1]) < Math.hypot(near[0] - gate[0], near[1] - gate[1]) ? spot : near), near[0] ?? ([gate[0] - 60, gate[1] + 60] as Point))
    const PARTS = 10
    const at = (part: number): Point => [arrival[0] + (gate[0] - arrival[0]) * part, arrival[1] + (gate[1] + 2 - arrival[1]) * part]
    for (let n = 0; n < PARTS; n++) box(strip(at(n / PARTS), at((n + 1.05) / PARTS), 13), (high * (n + 1)) / PARTS, lit(STREET, 0.92))
    const front0 = stand(gate[1] + 40)
    front0([up([gate[0] - 8, gate[1] + 1], high), up([gate[0] + 8, gate[1] + 1], high), up([gate[0] + 8, gate[1] + 1], high + 19), up([gate[0] - 8, gate[1] + 1], high + 19)], lit(STONE[0], 0.95))
    front0([up([gate[0] - 4.5, gate[1] + 1], high), up([gate[0] + 4.5, gate[1] + 1], high), up([gate[0] + 4.5, gate[1] + 1], high + 8), up([gate[0], gate[1] + 1], high + 12), up([gate[0] - 4.5, gate[1] + 1], high + 8)], DARK, 0.9)
    for (const aside of [-13, 13]) tower([gate[0] + aside, gate[1] + 2], 8, high + 27, STONE[0], STEEL, 17, 0.1)
    // Jetties, and boats.
    for (const x of [-20, 60, 140, 225, 310]) {
      const begin: Point = [x, front(0, x)]
      if (dryAt(x, begin[1] + 60) > -20) continue
      box(strip(begin, [x + 6, begin[1] + 42], 5), 2, hex('#8d7050'))
      for (const aside of [-8, 11]) if (random() < 0.7) ship([x + aside, begin[1] + 10], [x + aside + 2, begin[1] + 27 + random() * 6], random() < 0.3)
    }
    for (let n = 0; n < 60; n++) {
      const spot: Point = [-420 + random() * 860, 480 + random() * 300]
      if (dryAt(...spot) > -30 || !free(spot, 55)) continue
      const turn = random() * 2 * Math.PI
      ship(spot, [spot[0] + Math.cos(turn) * 13, spot[1] + Math.sin(turn) * 13], random() < 0.5)
    }
  })

  // ---------- Around it ----------

  /** Down in the valley, and not on the mountain. */
  const isLow = (spot: Point) => raiseStorholm(...spot) < 40 && spot[1] > 330 - Math.max(0, -spot[0] - 700) * 0.6
  for (const road of roads) {
    for (let i = 1; i < road.length; i++) {
      const [from, to] = [road[i - 1], road[i]]
      const long = Math.hypot(to[0] - from[0], to[1] - from[1])
      if (long < 1 || Math.hypot(...to) > 1700) continue
      const way: Point = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
      for (let along = 0; along < long; along += 13) {
        for (const aside of [-54, -34, -15, 15, 34, 54]) {
          const spot = pointAt(from, way, along, aside + random() * 5)
          if (random() < 0.12 + (Math.hypot(spot[0] - GATE, spot[1] - 340) - 100) / 650 + Math.abs(aside) / 170) continue
          if (toPath(roads, spot).away < 12 || spot[1] < front(0, spot[0]) + 24 || !isDry(circle(spot, 9), 6) || !free(spot, 7.5)) continue
          home(spot, way)
        }
      }
    }
  }
  for (let i = -18; i <= 14; i++) {
    for (let j = 4; j <= 26; j++) {
      const spot: Point = [i * 88 + (j % 2) * 20, j * 60 + i * 9]
      if (bump(i / 4.2, j / 5.5, 3.5) - spot[0] / 2600 < 0.02 || Math.hypot(spot[0] + 300, spot[1] - 650) > 1000 || !isLow(spot)) continue
      const shape = block(spot, [Math.cos(0.1), Math.sin(0.1)], 84, 56)
      if (toPath(roads, spot).away < 64 || !isDry(shape, 20) || !isCleared(shape, clearing) || !free(spot, 27)) continue
      field(shape, pick(['#bba95f', '#a89d5b', '#93995a', '#c6b472', '#8f8456'].map(hex)))
    }
  }
  for (let n = 0; n < 420; n++) {
    const spot: Point = [-1200 + random() * 2000, 380 + random() * 1150]
    if (toPath(roads, spot).away > 12 && spot[1] > front(0, spot[0]) + 20 && free(spot, 5)) tree(spot)
  }
  return clearing
}
