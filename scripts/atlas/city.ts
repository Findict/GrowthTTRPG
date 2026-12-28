// Draws cities for the closest images. They're seen at an angle: everything stands where it is on the map, but what's
// higher is drawn further north, so you see the roofs and the sides that face south.
//
// A city is made up from its id, so it's the same city every time. What it looks like depends on who built it: orian.ts,
// harland.ts and nord.ts, which also has villages, farms and bridges. Storholm has a file of its own. This file has what they build with, and turns it into pixels.

import { buildHarland } from './harland.ts'
import { buildBridge, buildFarm, buildFishers, buildHamlet, buildLodge, buildMill, buildStoneBridge, buildVillage } from './nord.ts'
import { buildOrian } from './orian.ts'
import { bump, hex, mix, smooth, type Color } from './paint.ts'
import { buildStorholm, raiseStorholm, reshapeStorholm } from './storholm.ts'
import { reshape } from './veldhaven.ts'
import { around, circle, longest, middleOf, sidesOf, strip, type Point } from './shapes.ts'

/** Cities that change the water they're on: how far a place is from the sea and from fresh water, in metres. */
export const RESHAPE: Record<string, typeof reshape> = { veldhaven: reshape, storholm: reshapeStorholm }
/** Cities that change the land they're on: how many metres higher it is. */
export const RAISE: Record<string, typeof raiseStorholm> = { storholm: raiseStorholm }

const STYLES = { orian: buildOrian, harland: buildHarland, village: buildVillage, farm: buildFarm, hamlet: buildHamlet, fishers: buildFishers, mill: buildMill, lodge: buildLodge, bridge: buildBridge, stonebridge: buildStoneBridge, storholm: buildStorholm }

export interface City {
  id: string
  lat: number
  lon: number
  /** Kilometres across. */
  size: number
  style: keyof typeof STYLES
  /** The paths that go through it, as [north, east] in degrees. */
  roads?: [number, number][][]
  /** What a village is built around. */
  layout?: 'road' | 'river' | 'green'
  /** How many metres wide a bridge's road is. */
  wide?: number
}

/** A city as a list of flat shapes, in the order they're painted. In metres from its middle: to the east, and to the south. */
export interface CityDrawing {
  lat: number
  lon: number
  /** Metres from the middle to each side: everything is inside that. */
  half: number
  /** The corners of all shapes, x and y, one after the other. */
  corners: Float32Array
  /** Where each shape's corners start, and after the last one where they end. */
  starts: Uint32Array
  /** 5 numbers for each shape: red, green, blue, how much it covers, and its layer. */
  paints: Float32Array
  /** The land around it that has been cleared: how large, which way it's turned, whether it's rectangular, how many times as long as it's wide, and where its middle is. */
  clearing: { key: number; size: number; along: Point; square: boolean; long?: number; at?: Point }
}

/** Ground: only where there's land. Fine: too small to see from further away. */
const LAYERS = { ground: 0, upright: 1, fine: 2 }

/** Metres north for every metre up: as if you look down at about 50°. */
const TILT = 0.8
const LIGHT: Point = [-Math.SQRT1_2, -Math.SQRT1_2]
const SHADOW: Color = [34, 38, 34]
const WINDOW: Color = [58, 50, 44]
const BEAM: Color = [88, 64, 46]

export interface House {
  /** Metres up to the roof, and from there to its top. */
  high: number
  roof: number
  wall: Color
  tiles: Color
  /** Which way the top of the roof goes. Left out: the long way. */
  along?: Point
  /** With slopes on all sides, instead of a wall up to the top at both ends. */
  hip?: boolean
  /** With wooden beams in the walls. */
  timber?: boolean
  chimney?: boolean
}

/** What a style gets to build a city with. */
export type Builder = ReturnType<typeof createBuilder>

function createBuilder({ id, size, layout = 'road', wide }: City, dryAt: (x: number, y: number) => number, half: number, roads: Point[][]) {
  let seed = [...id].reduce((sum, letter) => Math.imul(sum, 31) + letter.charCodeAt(0), 7) | 0
  const key = seed % 1000
  /** From 0 to 1. */
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)]

  interface Shape {
    corners: Point[]
    color: Color
    part: number
    layer: number
  }
  const ground: Shape[] = []
  const shadows: Shape[] = []
  /** Whatever stands further south is in front of the rest. */
  const upright: { south: number; shapes: Shape[] }[] = []

  const lit = (color: Color, light: number) => color.map((part) => Math.min(255, part * light)) as Color
  const facing = (out: Point) => out[0] * LIGHT[0] + out[1] * LIGHT[1]
  const up = ([x, y]: Point, high: number): Point => [x, y - high * TILT]
  const shadow = (shape: Point[], high: number) =>
    shadows.push({ corners: around([...shape, ...shape.map(([x, y]): Point => [x + high * 0.45, y + high * 0.45])]), color: SHADOW, part: 0.34, layer: LAYERS.upright })
  let from = 0
  function stand(at: number) {
    const shapes: Shape[] = []
    upright.push({ south: from + at, shapes })
    return (corners: Point[], color: Color, part = 1, layer = LAYERS.upright) => void shapes.push({ corners, color, part, layer })
  }
  type Draw = ReturnType<typeof stand>
  /** For something with levels: all that's drawn in here is in front of everything with a lower number, wherever it is. */
  function inOrder(number: number, draw: () => void) {
    from = number
    draw()
    from = 0
  }
  /** The sides you can see: the ones that face south. */
  function walls(draw: Draw, shape: Point[], from: number, to: number, color: Color, windows: boolean, timber = false) {
    for (const side of sidesOf(shape)) {
      if (side.out[1] < 0.02) continue
      draw([up(side.from, from), up(side.to, from), up(side.to, to), up(side.from, to)], lit(color, 0.86 + 0.16 * facing(side.out)))
      // Darker right under the roof.
      draw([up(side.from, to - 0.7), up(side.to, to - 0.7), up(side.to, to), up(side.from, to)], SHADOW, 0.3, LAYERS.fine)
      if (!windows) continue
      const line = (a: Point, b: Point) => draw(strip(a, b, 0.32), BEAM, 0.8, LAYERS.fine)
      if (timber) {
        for (let high = from + 3; high < to; high += 2.7) line(up(side.from, high), up(side.to, high))
        const posts = Math.max(1, Math.round(side.long / 2))
        for (let n = 0; n <= posts; n++) {
          const spot: Point = [side.from[0] + ((side.to[0] - side.from[0]) * n) / posts, side.from[1] + ((side.to[1] - side.from[1]) * n) / posts]
          line(up(spot, from + 0.4), up(spot, to))
        }
      }
      const at = (along: number): Point => [side.from[0] + (side.to[0] - side.from[0]) * along, side.from[1] + (side.to[1] - side.from[1]) * along]
      const across = Math.floor((side.long - 0.6) / 2.6)
      for (let high = from + 1; high + 2 < to; high += 2.7) {
        for (let n = 0; n < across; n++) {
          if (random() < 0.25) continue
          const [a, b] = [(n + 0.5) / across - 0.32 / side.long, (n + 0.5) / across + 0.32 / side.long].map(at)
          draw([up(a, high), up(b, high), up(b, high + 1.1), up(a, high + 1.1)], WINDOW, 0.6, LAYERS.fine)
        }
      }
    }
  }

  /** On a shape without dents. */
  function house(shape: Point[], { high, roof, wall, tiles, along = longest(shape), hip = false, timber = false, chimney = false }: House, from = 0) {
    const [x, y] = middleOf(shape)
    if (!from) shadow(shape, high + roof * 0.6)
    const draw = stand(from ? Math.max(...shape.map(([, y]) => y)) + 0.01 : y)
    walls(draw, shape, from, high, wall, true, timber)
    // The top of the roof is a line over the middle.
    const alongs = shape.map(([px, py]) => (px - x) * along[0] + (py - y) * along[1])
    const asides = shape.map(([px, py]) => Math.abs((py - y) * along[0] - (px - x) * along[1]))
    const reach = Math.max(0, Math.max(...alongs) - (hip ? Math.max(...asides) * 0.9 : 0))
    const ends: Point[] = [-1, 1].map((way) => [x + along[0] * reach * way, y + along[1] * reach * way])
    const nearest = (p: Point) => (Math.hypot(p[0] - ends[0][0], p[1] - ends[0][1]) < Math.hypot(p[0] - ends[1][0], p[1] - ends[1][1]) ? ends[0] : ends[1])
    // The far side first.
    for (const side of sidesOf(shape).sort((a, b) => a.out[1] - b.out[1])) {
      const [a, b] = [nearest(side.from), nearest(side.to)]
      const isEnd = !hip && a === b
      if (isEnd && side.out[1] < 0.02) continue
      const face = [up(side.from, high), up(side.to, high), up(b, high + roof), ...(a === b ? [] : [up(a, high + roof)])]
      draw(face, isEnd ? lit(wall, 0.86 + 0.16 * facing(side.out)) : lit(tiles, 0.98 + 0.24 * facing(side.out)))
      if (!isEnd && a !== b) draw(strip(up(a, high + roof), up(b, high + roof), 0.7), lit(tiles, 1.25), 0.5, LAYERS.fine)
    }
    if (chimney) {
      const spot: Point = [x + (ends[1][0] - x) * 0.55, y + (ends[1][1] - y) * 0.55]
      draw(strip(up(spot, high + roof - 0.8), up(spot, high + roof + 1.7), 1.1), [128, 96, 78], 1, LAYERS.fine)
      draw(strip(up(spot, high + roof + 1.4), up(spot, high + roof + 1.9), 1.1), [70, 58, 52], 1, LAYERS.fine)
    }
  }

  /** Something with a flat top, such as a wall. */
  function box(shape: Point[], high: number, color: Color, from = 0) {
    if (!from) shadow(shape, high)
    const draw = stand(from ? Math.max(...shape.map(([, y]) => y)) + 0.01 : middleOf(shape)[1])
    walls(draw, shape, from, high, color, false)
    draw(shape.map((p) => up(p, high)), lit(color, 1.1))
  }
  /** A round one, with a pointed roof if it has tiles. */
  function tower(at: Point, radius: number, high: number, color: Color, tiles?: Color, roof = radius * 2.4, from = 0) {
    const shape = circle(at, radius, radius > 15 ? 28 : 12)
    if (!from) shadow(shape, high + (tiles ? roof * 0.5 : 0))
    // What's on top of something else is in front of it.
    const draw = stand(at[1] + (from ? 60 + from / 10 : radius))
    walls(draw, shape, from, high, color, false)
    if (!tiles) return draw(shape.map((p) => up(p, high)), lit(color, 1.1))
    const wide = circle(at, radius * 1.18)
    for (const side of sidesOf(wide).sort((a, b) => a.out[1] - b.out[1])) {
      draw([up(side.from, high), up(side.to, high), up(at, high + roof)], lit(tiles, 0.98 + 0.26 * facing(side.out)))
    }
  }
  /** Half a ball, on top of a tower, with something shiny on it. */
  function dome(at: Point, radius: number, from: number, color: Color, top: Color) {
    const draw = stand(at[1] + radius + 40)
    const RINGS = 14
    for (let n = 0; n < RINGS; n++) {
      const angle = (n / RINGS) * (Math.PI / 2)
      const [wide, high] = [Math.cos(angle) * radius, from + Math.sin(angle) * radius * 1.15]
      const [x, y] = up(at, high)
      draw(circle([x, y], wide, 28), lit(color, 0.72 + 0.3 * (n / RINGS)))
      // Brighter towards the light.
      draw(circle([x - wide * 0.22, y - wide * 0.16], wide * 0.72, 24), lit(color, 0.86 + 0.42 * (n / RINGS)), 0.5)
    }
    const high = from + radius * 1.12
    walls(draw, circle(at, radius * 0.17), high, high + radius * 0.35, [236, 229, 212], false)
    for (const [wide, more] of [[0.2, 0.35], [0.14, 0.5], [0.07, 0.66]]) draw(circle(up(at, high + radius * more), radius * wide, 12), top)
  }
  function tree(at: Point, radius = 3 + random() * 1.8, from = 0) {
    if (!from && dryAt(...at) < 6) return
    const green = mix([66, 92, 48], [108, 124, 62], random())
    if (!from) shadows.push({ corners: circle([at[0] + radius * 0.8, at[1] + radius * 0.6], radius, 8), color: SHADOW, part: 0.3, layer: LAYERS.upright })
    const draw = stand(at[1])
    const top = up(at, from + radius * 1.3)
    draw(circle(top, radius, 9), lit(green, 0.78))
    draw(circle([top[0] - radius * 0.18, top[1] - radius * 0.2], radius * 0.74, 8), green)
    draw(circle([top[0] - radius * 0.34, top[1] - radius * 0.38], radius * 0.38, 7), lit(green, 1.22), 1, LAYERS.fine)
  }
  /** Something flat on the ground, over whatever was there. */
  const flat = (corners: Point[], color: Color, part = 1, fine = false) => {
    if (corners.length > 2) ground.push({ corners, color, part, layer: fine ? -1 : LAYERS.ground })
  }
  /** A field, with its furrows. */
  function field(shape: Point[], color: Color) {
    flat(shape, color, 0.94)
    const [dx, dy] = longest(shape)
    const asides = shape.map(([x, y]) => y * dx - x * dy)
    for (let at = Math.min(...asides) + 3; at < Math.max(...asides); at += 5) {
      flat(cut2(shape, [-dy, dx], at, at + 1.6), lit(color, 0.86), 0.4, true)
    }
  }
  /** The part of a shape between two lines. */
  const cut2 = (shape: Point[], [nx, ny]: Point, from: number, to: number) => {
    const side = (corners: Point[], way: number, upTo: number) =>
      corners.flatMap((a, i): Point[] => {
        const b = corners[(i + 1) % corners.length]
        const [da, db] = [(a[0] * nx + a[1] * ny) * way - upTo, (b[0] * nx + b[1] * ny) * way - upTo]
        const crossing: Point[] = da < 0 !== db < 0 ? [[a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]] : []
        return da <= 0 ? [a, ...crossing] : crossing
      })
    return side(side(shape, 1, to), -1, -from)
  }

  // ---------- The harbour ----------

  const WOOD = hex('#8d7050')
  function pier(shore: Point, out: Point, long: number) {
    const at = (by: number, aside = 0): Point => [shore[0] + out[0] * by - out[1] * aside, shore[1] + out[1] * by + out[0] * aside]
    box(strip(at(-14), at(long), 7), 1.8, WOOD)
    for (const side of [-1, 1]) {
      if (random() < 0.4) continue
      const from = 22 + random() * Math.max(0, long - 65)
      ship(at(from, 11 * side), at(from + 24 + random() * 8, 11 * side), random() < 0.35)
    }
  }
  /** `sails`: whether they're up. */
  function ship(from: Point, to: Point, sails = true) {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [dx, dy] = [(to[0] - from[0]) / 10, (to[1] - from[1]) / 10]
    const wide = 0.95
    const hull: Point[] = [
      [from[0] - dy * wide, from[1] + dx * wide],
      [from[0] + dx * 7 - dy * wide * 1.2, from[1] + dy * 7 + dx * wide * 1.2],
      to,
      [from[0] + dx * 7 + dy * wide * 1.2, from[1] + dy * 7 - dx * wide * 1.2],
      [from[0] + dy * wide, from[1] - dx * wide],
    ]
    box(hull, 2.4, [112, 80, 54])
    const draw = stand(Math.max(...hull.map(([, y]) => y)) + 0.1)
    // The deck, and one mast or three.
    draw(hull.map(([x, y]) => up([x + (middleOf(hull)[0] - x) * 0.22, y + (middleOf(hull)[1] - y) * 0.22], 2.4)), [168, 132, 92])
    const masts = long > 34 ? [2.4, 5, 7.4] : [4.6]
    for (const spot of masts.map((far): Point => [from[0] + dx * far, from[1] + dy * far]).sort((a, b) => a[1] - b[1])) {
      const high = long > 34 ? 26 : 20
      draw(strip(up(spot, 2), up(spot, high), 0.8), [84, 62, 44])
      if (sails) draw([up([spot[0] - 5.5, spot[1]], 7), up([spot[0] + 5.5, spot[1]], 7), up([spot[0] + 4.5, spot[1]], high - 3), up([spot[0] - 4.5, spot[1]], high - 3)], [235, 228, 210])
      else draw(strip(up([spot[0] - 5, spot[1]], high - 5), up([spot[0] + 5, spot[1]], high - 5), 1.1), [226, 217, 196])
    }
  }
  /** Piers all along the water that's this near the middle, straight out from the shore. */
  function harbour(isNear: (at: Point) => boolean, apart: number, long: number) {
    const piers: Point[] = []
    for (let n = 0; n < 240; n++) {
      const angle = (n / 240) * 2 * Math.PI
      const [dx, dy] = [Math.cos(angle), Math.sin(angle)]
      let away = 60
      while (isNear([dx * away, dy * away]) && dryAt(dx * away, dy * away) > 0) away += 3
      const shore: Point = [dx * away, dy * away]
      if (!isNear(shore) || piers.some(([x, y]) => Math.hypot(x - shore[0], y - shore[1]) < apart)) continue
      const out = inland(shore, 20).map((part) => -part) as Point
      // Only where the water's wide enough.
      if (dryAt(shore[0] + out[0] * (long + 25), shore[1] + out[1] * (long + 25)) > -55) continue
      piers.push(shore)
      pier(shore, out, long * (0.8 + random() * 0.3))
    }
  }
  /** Which way is away from the water. */
  function inland([x, y]: Point, over: number): Point {
    const [dx, dy] = [dryAt(x + over, y) - dryAt(x - over, y), dryAt(x, y + over) - dryAt(x, y - over)]
    const steep = Math.hypot(dx, dy)
    return steep < 1e-6 ? [0, -1] : [dx / steep, dy / steep]
  }
  const isDry = (shape: Point[], by: number) => shape.every(([x, y]) => dryAt(x, y) > by)

  function shapes() {
    const all = [...ground, ...shadows, ...upright.sort((a, b) => a.south - b.south).flatMap(({ shapes }) => shapes)]
    return all
  }
  /** Whether all corners of a shape are where the trees have been cut. */
  const isCleared = (shape: Point[], clearing: CityDrawing['clearing']) => shape.every(([x, y]) => clearedAt({ clearing }, x, y) > 0.95)
  return { id, layout, wide, isCleared, R: (size * 1000) / 2, half, key, random, pick, dryAt, isDry, inland, roads, flat, field, house, box, tower, dome, tree, pier, ship, harbour, shade: shadow, stand, up, lit, facing, inOrder, shapes }
}

const share = <T extends Float32Array | Uint32Array>(to: T, from: ArrayLike<number>): T => {
  to.set(from)
  return to
}

/** `dry`: how many kilometres a place is from the nearest water. Below 0 it's in it. */
export function drawCity(city: City, dry: (lat: number, lon: number) => number, kmPerDegree: number): CityDrawing {
  const { lat, lon, size, style, roads = [] } = city
  const half = size * 1500
  // How far from the water, looked up once for every 15 metres.
  const GRID = 15
  const across = Math.ceil((2 * half) / GRID) + 2
  const drys = new Float32Array(across * across)
  for (let j = 0; j < across; j++) {
    for (let i = 0; i < across; i++) {
      const [x, y] = [i * GRID - half, j * GRID - half]
      drys[j * across + i] = dry(lat - y / 1000 / kmPerDegree, lon + x / 1000 / kmPerDegree / Math.cos((lat * Math.PI) / 180)) * 1000
    }
  }
  const dryAt = (x: number, y: number) => {
    const fx = Math.min(across - 1.001, Math.max(0, (x + half) / GRID))
    const fy = Math.min(across - 1.001, Math.max(0, (y + half) / GRID))
    const [i, j] = [Math.floor(fx), Math.floor(fy)]
    const [u, v] = [fx - i, fy - j]
    const n = j * across + i
    return (drys[n] * (1 - u) + drys[n + 1] * u) * (1 - v) + (drys[n + across] * (1 - u) + drys[n + across + 1] * u) * v
  }

  const paths = roads.map((road) => road.map(([north, east]): Point => [(east - lon) * kmPerDegree * Math.cos((lat * Math.PI) / 180) * 1000, (lat - north) * kmPerDegree * 1000]))
  const builder = createBuilder(city, dryAt, half, paths)
  const clearing = STYLES[style](builder)
  const shapes = builder.shapes()
  const corners = shapes.flatMap(({ corners }) => corners.flat())
  const starts = [0]
  for (const { corners } of shapes) starts.push(starts[starts.length - 1] + corners.length)
  // Shared, so every worker reads the same ones.
  const floats = (from: number[]) => share(new Float32Array(new SharedArrayBuffer(from.length * 4)), from)
  return {
    lat,
    lon,
    half,
    corners: floats(corners),
    starts: share(new Uint32Array(new SharedArrayBuffer(starts.length * 4)), starts),
    paints: floats(shapes.flatMap(({ color, part, layer }) => [...color, part, layer])),
    clearing,
  }
}

/** How much a place around a city has been cleared of trees, from 0 to 1. */
export function clearedAt({ clearing: { key, size, along, square, long = 1, at = [0, 0] } }: Pick<CityDrawing, 'clearing'>, east: number, south: number): number {
  const [x, y] = [east - at[0], south - at[1]]
  const narrow = Math.sqrt(long)
  const [u, v] = [Math.abs(x * along[0] + y * along[1]) / narrow, Math.abs(y * along[0] - x * along[1]) * narrow]
  const away = (square ? (u ** 4 + (v * 1.25) ** 4) ** 0.25 : Math.hypot(u, v)) / size
  if (away > 1.5) return 0
  // Around a village the forest comes closer in some places than in others.
  const [wide, ragged] = size < 700 ? [size * 0.45, 0.36] : [420, 0.14]
  return smooth(1, 0.94, away + bump(x / wide + key, y / wide, 2.5) * ragged + bump(x / 90, y / 90, key) * 0.04 + bump(x / 25, y / 25, key) * 0.015)
}

/** Part of a city as pixels: what's flat on the ground, and what stands on it. Red, green, blue and how much there is. */
export interface CityPixels {
  left: number
  top: number
  /** Metres in a pixel. */
  step: number
  wide: number
  ground: Float32Array
  upright: Float32Array
}

/** Null when there's nothing of the city there. */
export function paintCity({ half, corners, starts, paints }: CityDrawing, box: { left: number; top: number; right: number; bottom: number }, step: number): CityPixels | null {
  // On whole steps from the city's middle, so images next to each other get the same pixels.
  const [left, top] = [box.left, box.top].map((side) => Math.floor(Math.max(-half, side) / step) - 1)
  const wide = Math.ceil(Math.min(half, box.right) / step) + 2 - left
  const high = Math.ceil(Math.min(half, box.bottom) / step) + 2 - top
  if (wide <= 3 || high <= 3) return null
  const ground = new Float32Array(wide * high * 4)
  const upright = new Float32Array(wide * high * 4)
  const cover = new Float32Array(wide)
  const crossed = new Float64Array(32)
  const SUB = 4
  for (let shape = 0; shape + 1 < starts.length; shape++) {
    const [from, to] = [starts[shape], starts[shape + 1]]
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    for (let n = from; n < to; n++) {
      const x = corners[n * 2] / step - left
      const y = corners[n * 2 + 1] / step - top
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
    if (x1 <= 0 || y1 <= 0 || x0 >= wide || y0 >= high) continue
    const layer = paints[shape * 5 + 4]
    const isFine = layer === LAYERS.fine || layer === -1
    if (isFine && step > 3) continue
    const pixels = layer <= 0 ? ground : upright
    const first = Math.max(0, Math.floor(x0))
    const last = Math.min(wide, Math.ceil(x1))
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(high, Math.ceil(y1)); y++) {
      cover.fill(0, first, last)
      for (let sub = 0; sub < SUB; sub++) {
        const at = y + (sub + 0.5) / SUB
        let count = 0
        for (let n = from; n < to; n++) {
          const next = n + 1 < to ? n + 1 : from
          const ay = corners[n * 2 + 1] / step - top
          const by = corners[next * 2 + 1] / step - top
          if (ay > at === by > at) continue
          const ax = corners[n * 2] / step - left
          const bx = corners[next * 2] / step - left
          crossed[count++] = ax + ((at - ay) / (by - ay)) * (bx - ax)
        }
        // None of the shapes have dents, so there are two crossings, or none.
        if (count < 2) continue
        const begin = Math.max(first, Math.min(crossed[0], crossed[1]))
        const end = Math.min(last, Math.max(crossed[0], crossed[1]))
        for (let x = Math.floor(begin); x < end; x++) cover[x] += (Math.min(x + 1, end) - Math.max(x, begin)) / SUB
      }
      for (let x = first; x < last; x++) {
        const part = Math.min(1, cover[x]) * paints[shape * 5 + 3]
        if (part <= 0) continue
        const i = (y * wide + x) * 4
        for (let n = 0; n < 3; n++) pixels[i + n] = pixels[i + n] * (1 - part) + paints[shape * 5 + n] * part
        pixels[i + 3] = pixels[i + 3] * (1 - part) + part
      }
    }
  }
  return { left: left * step, top: top * step, step, wide, ground, upright }
}
