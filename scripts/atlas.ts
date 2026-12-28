// Cuts the map of Myrria (atlas/Myrria.map, a save of Azgaar's Fantasy Map Generator) into the images the globe is
// covered with, in public/atlas: tiles for the land, and cultures for who lives where. Run it with "npm run atlas" after
// changing the map. To only make one area's closer images again, e.g. after changing how a city
// is drawn: npm run atlas -- veldhaven
// For only the borders and the cultures: npm run atlas -- --borders
//
// First the whole world is drawn flat, large, from the map's data: land, heights, climate, rivers, lakes and ice. Then
// every tile takes its own part of that (src/logic/atlas/healpix.ts), at every level. The closer images that some areas
// have are painted one by one instead (atlas/detail.ts), with their cities (atlas/city.ts).
//
// Some cultures' land looks the way it's described instead of what the map's climate makes of it: "ground" in
// src/data/json/cultures.json. The outlines of the cultures and regions are only in the map when it was saved with the
// Cultures layer and the borders on.

import { once } from 'node:events'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { detailTiles, FACES, KM_AROUND, settledAreas, tilePath, tileToLatLon, type DetailArea, type Settlement, type Tile } from '../src/logic/atlas/healpix.ts'
import { drawCity, type City, type CityDrawing } from './atlas/city.ts'
import { createDetail, FIELDS, type MapData, type Path, type Site } from './atlas/detail.ts'
import { jpeg, png } from './atlas/images.ts'
import { ARCTIC_ROCK as CLIFF, bump, crags, createPaint, FROZEN, GROUNDS, hex, highlandOf, highlandShare, mix, RIVER, ROCK, smooth, SNOW, WANDER, type Color, type Ground } from './atlas/paint.ts'
import { courseThrough, divide, linesBetween, ontoRivers, regrow, smoothed, withoutLoose } from './atlas/borders.ts'
import { bridgesOf, layPath, meeting, roadsIn } from './atlas/roads.ts'
import { settle } from './atlas/settle.ts'
import { audit, carved, drain, metresOf, VALLEY, type River } from './atlas/rivers.ts'
import { linesAt, plainShare, rangesAt, reliefAt, simpler, smallIslands, withHills, type Point, type Relief } from './atlas/terrain.ts'

const ROOT = new URL('../', import.meta.url)
const OUT = new URL('public/atlas/', ROOT)
/** Pixels along a tile's side, and how many levels the whole globe has: as in src/logic/atlas/tiles.ts. */
const SIZE = 512
const LEVELS = 5
/** How many of those are cut from the flat drawing. The others are painted one by one: it isn't sharp enough for them. */
const FLAT_LEVELS = 3
/** How many pixels of the flat drawing one of the map's is. */
const SCALE = 4
/** Up to which level there are images of who lives where: as in src/logic/atlas/tiles.ts. */
const OVERLAY_LEVELS = 4
/** Metres between the lines of equal height. */
const HEIGHT_STEP = 200

// ---------- The flat drawing ----------

interface Culture {
  id: string
  name: string
  color: string
  lives: Record<string, number>
  ground?: Ground
  /** More or less forest than the land would have by itself: from −1 to 1. */
  forest?: number
}
const readData = (name: string) => JSON.parse(readFileSync(new URL(`src/data/json/${name}.json`, ROOT), 'utf8')) as unknown
const cultures = readData('cultures') as Culture[]

/**
 * Borders that don't find a sensible way by themselves. From one end to the other, a bit past both, as [north, east]: in
 * between it goes along rivers and ridges where it can.
 */
const COURSES: { between: [string, string]; through: [number, number][] }[] = [
  // Over the hills in the west, straight across the gap at their end, and up the little river to the high mountains.
  { between: ['harland', 'axon-norte'], through: [[-22.69, -100.7], [-22.69, -99.96], [-24.55, -98.05], [-23.43, -96.31], [-20.49, -91.87], [-17.65, -85.4], [-17.25, -83.4], [-18.71, -79.64], [-20.235, -77.714], [-20.45, -77.5]] },
]

/** A point of a border, in the map's pixels, and whether it's on the middle of a river there. */
interface BorderPoint {
  at: Point
  river: boolean
}

interface Drawing {
  /** Red, green and blue of each pixel. */
  flat: Uint8Array
  /** Whose land each pixel is: 1 for the first of the cultures, 0 for nobody's. */
  owners: Uint8Array
  W: number
  H: number
  /** The lines between regions, in the map's pixels. */
  borders: BorderPoint[][]
  /** The lines of equal height: how many metres, and the line in the map's pixels. */
  heightLines: [number, Point[]][]
  /** What the closer images are painted from. */
  map: MapData
}

/** Memory that every worker reads, instead of a copy each. */
const shared = (numbers: ArrayLike<number>) => {
  const all = new Float32Array(new SharedArrayBuffer(numbers.length * 4))
  all.set(numbers)
  return all
}

/** `flatToo`: also the drawing itself, not only what the closer images need. */
/** `sites`: where the cities are. No small rivers or lakes there. */
function drawWorld(flatToo: boolean, sites: Site[]): Drawing {
  const sections = readFileSync(new URL('atlas/Myrria.map', ROOT), 'utf8').split('\r\n')
  const [width, height] = sections[0].split('|').slice(4, 6).map(Number)
  const grid = JSON.parse(sections[6]) as { cellsX: number; cellsY: number; points: [number, number][] }
  const { NORTH, bumps, edges, painted, varied, seaAt, snowAt, arcticHeight, frozenAt, icySlope } = createPaint(width, height)
  const scale = KM_AROUND / width
  const numbers = (section: number) => sections[section].split(',').map(Number)
  /** Per cell. A height under 20 is sea. */
  const [heights, rains, temperatures] = [numbers(7), numbers(8), numbers(11)]
  const features = (JSON.parse(sections[12]) as (0 | { i: number; type: string })[]).filter((f) => f !== 0)
  const drawing = sections[5]
  const pathOf = (id: string) => /\sd="([^"]*)"/.exec(new RegExp(`<path[^>]*id="${id}"[^>]*>`).exec(drawing)?.[0] ?? '')?.[1] ?? ''

  /** A path's outlines, with its curves as short lines. */
  function outlines(path: string): Point[][] {
    const lines: Point[][] = []
    let at: Point = [0, 0]
    for (const [, command, rest] of path.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) {
      const n = (rest.match(/-?[\d.]+/g) ?? []).map(Number)
      if (command === 'M') lines.push([(at = [n[0], n[1]])])
      const line = lines[lines.length - 1]
      if (command === 'L') for (let i = 0; i < n.length; i += 2) line.push((at = [n[i], n[i + 1]]))
      const order = command === 'C' ? 3 : command === 'Q' ? 2 : 0
      for (let i = 0; order && i < n.length; i += order * 2) {
        const p: Point[] = [at]
        for (let k = 0; k < order; k++) p.push([n[i + k * 2], n[i + k * 2 + 1]])
        for (let step = 1; step <= 6; step++) {
          let q = p
          while (q.length > 1) q = q.slice(1).map((b, k): Point => [q[k][0] + ((b[0] - q[k][0]) * step) / 6, q[k][1] + ((b[1] - q[k][1]) * step) / 6])
          line.push(q[0])
        }
        at = p[order]
      }
    }
    return lines
  }

  const W = width * SCALE
  const H = height * SCALE

  /** Fills an outline in, from 0 to 255 for how much of each pixel it covers. */
  function fill(mask: Uint8Array, lines: Point[][], value = 255) {
    const SUB = 4
    const edges = lines.flatMap((line) => line.map((a, i): [Point, Point] => [a, line[(i + 1) % line.length]]))
    let [top, bottom] = [Infinity, -Infinity]
    for (const [[, y]] of edges) [top, bottom] = [Math.min(top, y), Math.max(bottom, y)]
    // Which edges cross a row, so not every row looks at all of them.
    const first = Math.max(0, Math.floor(top * SCALE))
    const last = Math.min(H - 1, Math.floor(bottom * SCALE))
    const rows: [Point, Point][][] = Array.from({ length: Math.max(0, last - first + 1) }, () => [])
    for (const edge of edges) {
      const [a, b] = [edge[0][1] * SCALE, edge[1][1] * SCALE]
      if (a === b) continue
      for (let y = Math.max(first, Math.floor(Math.min(a, b))); y <= Math.min(last, Math.floor(Math.max(a, b))); y++) rows[y - first].push(edge)
    }
    const cover = new Float32Array(W)
    rows.forEach((row, r) => {
      let [from, to] = [W, -1]
      for (let sub = 0; sub < SUB; sub++) {
        const y = (first + r + (sub + 0.5) / SUB) / SCALE
        const xs: number[] = []
        for (const [[ax, ay], [bx, by]] of row) if (ay > y !== by > y) xs.push((ax + ((y - ay) / (by - ay)) * (bx - ax)) * SCALE)
        xs.sort((a, b) => a - b)
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const [x0, x1] = [Math.max(0, xs[i]), Math.min(W, xs[i + 1])]
          for (let x = Math.floor(x0); x < x1; x++) cover[x] += (Math.min(x + 1, x1) - Math.max(x, x0)) / SUB
          from = Math.min(from, Math.floor(x0))
          to = Math.max(to, Math.ceil(x1))
        }
      }
      for (let x = from; x < Math.min(W, to); x++) {
        const i = (first + r) * W + x
        mask[i] = Math.max(mask[i], Math.min(1, cover[x]) * value)
        cover[x] = 0
      }
    })
  }

  const land = new Uint8Array(W * H)
  const water = new Uint8Array(W * H)
  const ice = new Uint8Array(new SharedArrayBuffer(W * H))
  for (const { i, type } of features) if (type !== 'ocean') fill(type === 'lake' ? water : land, outlines(pathOf(`feature_${i}`)))
  for (const { type, points } of JSON.parse(sections[39]) as { type: string; points: Point[] }[]) if (type === 'glacier') fill(ice, [points])

  const DRY = [hex('#e3cf94'), hex('#d8cb8a'), hex('#b3ab88')]
  const WET = [hex('#6d9a4d'), hex('#7ba25d'), hex('#6c8a6a')]
  const MEADOW = hex('#94a95f')
  const TUNDRA = hex('#aaa68c')

  /** The colour of land with this much rain, at this temperature. */
  function ground(rain: number, temperature: number): Color {
    const wet = smooth(3, 20, rain)
    const cool = smooth(18, 4, temperature)
    const part = (from: Color[]) => (cool < 0.5 ? mix(from[0], from[1], cool * 2) : mix(from[1], from[2], cool * 2 - 1))
    return mix(mix(part(DRY), part(WET), wet), TUNDRA, smooth(1, -5, temperature))
  }

  // ---------- The Arctic Front ----------

  /**
   * It's larger than on the map: 1.7 times as wide around the pole. Only what sticks out furthest isn't, or it would be next
   * to Socco. From how many degrees something is from the pole, to how many it is on the map.
   */
  const onMap = (away: number) => (away < 17 ? away / 1.7 : 10 + (away - 17) / 0.85)
  // Flat, its coast is as wide as the whole map: around the pole that would make long, thin wedges. So its coast is where
  // about half of what's around it is land, measured on the globe.
  const northern = Math.ceil(NORTH) * SCALE
  const around = new Float32Array(new SharedArrayBuffer(W * northern * 4))
  {
    const from = land.slice(0, W * northern * 2)
    const rings = [1.2, 2.5, 3.8].flatMap((away) => Array.from({ length: 10 }, (_, n) => [away, (n / 10) * 2 * Math.PI + away]))
    for (let y = 0; y < northern; y++) {
      const [lat, STEP] = [Math.PI / 2 - (y / H) * Math.PI, Math.PI / 180]
      // Where to look, for this row: the same steps on the globe, whichever way around it is.
      const looks = rings.map(([away, way]) => {
        const there = Math.asin(Math.sin(lat) * Math.cos(away * STEP) + Math.cos(lat) * Math.sin(away * STEP) * Math.cos(way))
        const turn = Math.atan2(Math.sin(way) * Math.sin(away * STEP) * Math.cos(lat), Math.cos(away * STEP) - Math.sin(lat) * Math.sin(there))
        return [Math.round((onMap((Math.PI / 2 - there) / STEP) / 180) * H) * W, Math.round((turn / (2 * Math.PI)) * W) + W]
      })
      for (let x = 0; x < W; x++) {
        let sum = 0
        for (const [row, across] of looks) sum += from[row + ((x + across) % W)]
        around[y * W + x] = sum / looks.length / 255
      }
      // Evened out over a degree or so on the globe: without that, thin slices of the map stick out as spikes.
      const reach = Math.min(Math.floor(W / 4), Math.round(((0.7 / 360) * W) / Math.max(0.01, Math.cos(lat))))
      for (let pass = 0; pass < 2; pass++) {
        const row = around.slice(y * W, (y + 1) * W)
        let sum = 0
        for (let x = -reach; x <= reach; x++) sum += row[(x + W) % W]
        for (let x = 0; x < W; x++) {
          around[y * W + x] = sum / (reach * 2 + 1)
          sum += row[(x + reach + 1) % W] - row[(x - reach + W) % W]
        }
      }
      for (let x = 0; x < W; x++) {
        around[y * W + x] += bumps(x / SCALE, y / SCALE, 5, 22) * 0.24
        land[y * W + x] = Math.round(smooth(0.42, 0.44, around[y * W + x]) * 255)
      }
    }
  }

  // ---------- Small islands ----------

  const isLand = (x: number, y: number) => land[Math.min(H - 1, Math.max(0, Math.round(y * SCALE))) * W + ((Math.round(x * SCALE) + W) % W)] > 127
  const islets = smallIslands(width, height, (x, y, most) => {
    const across = Math.cos(Math.PI / 2 - (y / height) * Math.PI)
    for (let away = 0; away < most; away += 0.6) {
      for (let n = 0; n < 20; n++) if (isLand(x + (Math.cos((n / 10) * Math.PI) * away) / across, y + Math.sin((n / 10) * Math.PI) * away)) return away
    }
    return most
  })
  for (const { outline } of islets) fill(land, [outline])

  // ---------- Whose land it is ----------

  const owners = new Uint8Array(new SharedArrayBuffer(W * H))
  const NOBODY = 255
  const mask = new Uint8Array(W * H)
  // The map's own numbers for the cultures. 0 is land without one: the Arctic Front.
  for (const { i, name, removed } of JSON.parse(sections[13]) as { i: number; name: string; removed?: boolean }[]) {
    if (removed) continue
    const path = pathOf(`culture${i}`)
    const at = cultures.findIndex((culture) => culture.name === name.replace(/ \(.*/, ''))
    if (i && at < 0) console.warn(`${name} is on the map, but not in cultures.json.`)
    if (!path) {
      if (i) console.warn(`${name} has no outline: save the map with the Cultures layer on.`)
      continue
    }
    const lines = outlines(path)
    fill(mask, lines)
    // Only the rows it's in, and empty again for the next one.
    let [top, bottom] = [Infinity, -Infinity]
    for (const line of lines) for (const [, y] of line) [top, bottom] = [Math.min(top, y), Math.max(bottom, y)]
    const last = Math.min(H, Math.ceil(bottom * SCALE) + 1) * W
    for (let p = Math.max(0, Math.floor(top * SCALE)) * W; p < last; p++) {
      if (mask[p] > 127) owners[p] = i ? at + 1 : NOBODY
      mask[p] = 0
    }
  }
  owners.fill(NOBODY, 0, W * northern)
  // Small islands belong to the nearest people, if there are any around.
  const theirs = islets.map(({ x, y }) => {
    const [px, py, REACH] = [Math.round(x * SCALE), Math.round(y * SCALE), 70 * SCALE]
    let [least, found] = [REACH, 0]
    for (let dy = -REACH; dy <= REACH; dy += 6) {
      for (let dx = -REACH; dx <= REACH; dx += 6) {
        const owner = owners[Math.min(H - 1, Math.max(0, py + dy)) * W + ((px + dx + W) % W)]
        const away = Math.hypot(dx, dy)
        if (owner && owner !== NOBODY && away < least) [least, found] = [away, owner]
      }
    }
    return found
  })
  islets.forEach(({ x, y }, n) => {
    const [px, py, REACH] = [Math.round(x * SCALE), Math.round(y * SCALE), 2 * SCALE]
    if (theirs[n]) for (let dy = -REACH; dy <= REACH; dy++) for (let dx = -REACH; dx <= REACH; dx++) owners[(py + dy) * W + ((px + dx + W) % W)] = theirs[n]
  })
  // The outlines are rougher than the coast: what's between them goes to whoever is next to it.
  let edge: number[] = []
  for (let p = W; p < owners.length - W; p++) {
    if (owners[p] && !(owners[p - 1] && owners[p + 1] && owners[p - W] && owners[p + W])) edge.push(p)
  }
  for (let step = 0; step < 6 * SCALE; step++) {
    const next: number[] = []
    for (const p of edge) {
      for (const q of [p - 1, p + 1, p - W, p + W]) {
        if (q < 0 || q >= owners.length || owners[q]) continue
        owners[q] = owners[p]
        next.push(q)
      }
    }
    edge = next
  }

  // How much of each ground there is around every pixel of the map. Blurred, so one goes over into the next. The last one
  // is land that looks as its climate makes it.
  const kinds = [...GROUNDS, null]
  const shares = kinds.map((kind) => {
    let share = new Float32Array(width * height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = (y * SCALE + 2) * W + x * SCALE + 2
        const owner = owners[p]
        const here = owner === NOBODY ? 'ice' : (cultures[owner - 1]?.ground ?? null)
        share[y * width + x] = land[p] && here === kind ? 1 : 0
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      share = blur(blur(share, width, height, 1, width), height, width, width, 1)
    }
    return share
  })
  function blur(from: Float32Array, length: number, lines: number, step: number, line: number, RADIUS = 9): Float32Array {
    const to = new Float32Array(from.length)
    for (let n = 0; n < lines; n++) {
      let sum = 0
      for (let k = -RADIUS; k < length; k++) {
        if (k + RADIUS < length) sum += from[n * line + (k + RADIUS) * step]
        if (k - RADIUS - 1 >= 0) sum -= from[n * line + (k - RADIUS - 1) * step]
        if (k >= 0) to[n * line + k * step] = Math.max(0, sum) / (2 * RADIUS + 1)
      }
    }
    return to
  }
  /** Worked out once per pixel of the map: it changes slowly. */
  const grounds = new Map<number, number[]>()
  function groundsAt(mapX: number, mapY: number): number[] {
    const [ix, iy] = [Math.floor(mapX), Math.min(height - 2, Math.floor(mapY))]
    const [px, py] = [mapX - ix, mapY - iy]
    if (!px && !py) return groundsOf(ix, iy)
    const [a, b, c, d] = [groundsOf(ix, iy), groundsOf((ix + 1) % width, iy), groundsOf(ix, iy + 1), groundsOf((ix + 1) % width, iy + 1)]
    return a.map((part, n) => (part * (1 - px) + b[n] * px) * (1 - py) + (c[n] * (1 - px) + d[n] * px) * py)
  }
  function groundsOf(x: number, y: number): number[] {
    const known = grounds.get(y * width + x)
    if (known) return known
    // Not a straight line from one to the next.
    const [gx, gy] = [Math.min(width - 1.001, Math.max(0, x + bumps(x, y, 5, 20) * WANDER)), Math.min(height - 1.001, Math.max(0, y + bumps(x + 300, y, 5, 20) * WANDER))]
    const p = Math.floor(gy) * width + Math.floor(gx)
    const [px, py] = [gx % 1, gy % 1]
    const found = shares.map((share) => (share[p] * (1 - px) + share[p + 1] * px) * (1 - py) + (share[p + width] * (1 - px) + share[p + width + 1] * px) * py)
    const all = found.reduce((sum, part) => sum + part, 0)
    const parts = all > 1e-4 ? found.map((part) => part / all) : found.map((_, n) => (n === kinds.length - 1 ? 1 : 0))
    grounds.set(y * width + x, parts)
    return parts
  }

  // What changes slowly over the map is worked out once per pixel of the map itself: the average of the cells around it.
  // Land only looks at land and sea at sea, so the coast doesn't blur.
  const fields = new Float32Array(new SharedArrayBuffer(width * height * FIELDS * 4))
  const wetness = new Float32Array(width * height)
  const REACH = 2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [column, row] = [Math.floor((x / width) * grid.cellsX), Math.floor((y / height) * grid.cellsY)]
      const sum = [0, 0, 0, 0]
      let [onLand, atSea, depth] = [1e-9, 1e-9, 0]
      let [temperature, all, wet] = [0, 1e-9, 0]
      for (let r = Math.max(0, row - REACH); r <= Math.min(grid.cellsY - 1, row + REACH); r++) {
        for (let c = column - REACH; c <= column + REACH; c++) {
          // The map's left and right edges are next to each other on the globe.
          const around = Math.floor(c / grid.cellsX)
          const cell = r * grid.cellsX + c - around * grid.cellsX
          const cx = grid.points[cell][0] + around * width
          const cy = grid.points[cell][1]
          const weight = Math.exp(-((cx - x) ** 2 + (cy - y) ** 2) / 36)
          all += weight
          temperature += temperatures[cell] * weight
          if (heights[cell] >= 20) {
            onLand += weight
            sum[0] += heights[cell] * weight
            wet += smooth(3, 20, rains[cell]) * weight
            for (const [n, part] of ground(rains[cell], temperatures[cell]).entries()) sum[n + 1] += part * weight
          } else {
            atSea += weight
            depth += heights[cell] * weight
          }
        }
      }
      const found = onLand > 1e-6
      fields.set(
        [found ? sum[0] / onLand : 20, ...(found ? sum.slice(1).map((part) => part / onLand) : ground(12, temperature / all)), depth / atSea, temperature / all, onLand / all, 0, 0, 0],
        (y * width + x) * FIELDS,
      )
      wetness[y * width + x] = found ? wet / onLand : 0
    }
  }
  // Towards the poles the map's cells are thin slices: there it's as cold, and the sea as deep, as further around too.
  for (const n of [4, 5]) {
    const north = Float32Array.from({ length: width * height }, (_, at) => fields[at * FIELDS + n])
    for (let y = 0; y < height; y++) {
      const reach = Math.min(Math.floor(width / 4), Math.round(8 / Math.max(0.01, Math.cos(Math.PI / 2 - ((y + 0.5) / height) * Math.PI))) - 8)
      for (let pass = 0; reach > 0 && pass < 2; pass++) {
        const row = north.slice(y * width, (y + 1) * width)
        let sum = 0
        for (let x = -reach; x <= reach; x++) sum += row[(x + width) % width]
        for (let x = 0; x < width; x++) {
          north[y * width + x] = sum / (reach * 2 + 1)
          sum += row[(x + reach + 1) % width] - row[(x - reach + width) % width]
        }
      }
    }
    north.forEach((value, at) => (fields[at * FIELDS + n] = value))
  }
  // The water around small islands is shallow too, and they're a bit higher than the beach.
  for (const { x, y } of islets) {
    for (let py = Math.floor(y) - 7; py <= y + 7; py++) {
      for (let px = Math.floor(x) - 9; px <= x + 9; px++) {
        const at = (py * width + ((px + width) % width)) * FIELDS
        const near = Math.exp(-((Math.hypot((px - x) * Math.cos(Math.PI / 2 - (y / height) * Math.PI), py - y) / 3.2) ** 2))
        fields[at] = Math.max(fields[at], 20 + near * 2.5)
        fields[at + 6] = Math.min(0.6, fields[at + 6] + near * 0.2)
      }
    }
  }

  // Our own mountain ranges, on top of what the map has. Not in the sea.
  for (let y = Math.ceil(NORTH); y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * FIELDS
      const range = fields[at + 6] > 0.3 ? rangesAt(x, y, width, height) * smooth(0.45, 0.85, fields[at + 6]) : 0
      fields[at] += range
      fields[at + 9] = range
    }
  }

  // The map's heights go up and down from one of its cells to the next. In plains they become a slow slope.
  const plainAt = (at: number) => {
    const [x, y] = [at % width, Math.floor(at / width)]
    const h = fields[at * FIELDS] - 20
    return plainShare(h, fields[at * FIELDS + 9], h > 8 ? highlandShare(groundsAt(x, y)) : 0)
  }
  /** Every height becomes more like those around it, up to about 15 kilometres away. Only in plains. */
  function smoothPlains(wide: number) {
    const plain = Float32Array.from({ length: width * height }, (_, at) => (at < (NORTH + 1) * width || fields[at * FIELDS + 6] < 0.2 ? 0 : plainAt(at)))
    const [sums, shares] = [new Float32Array(width * height), new Float32Array(width * height)]
    const far = Math.ceil(wide * 2.5)
    const weights = (d: number) => Math.exp(-((d / wide) ** 2) / 2)
    // First to the north and south, then to the east and west.
    for (let y = 0; y < height; y++) {
      for (let dy = -far; dy <= far; dy++) {
        const from = y + dy
        if (from < NORTH || from >= height) continue
        const weight = weights(dy)
        for (let x = 0; x < width; x++) {
          const share = weight * fields[(from * width + x) * FIELDS + 6]
          sums[y * width + x] += fields[(from * width + x) * FIELDS] * share
          shares[y * width + x] += share
        }
      }
    }
    for (let y = Math.ceil(NORTH); y < height; y++) {
      const across = Math.max(0.15, Math.cos(Math.PI / 2 - (y / height) * Math.PI))
      const reach = Math.ceil(far / across)
      const along = Array.from({ length: reach * 2 + 1 }, (_, n) => weights((n - reach) * across))
      for (let x = 0; x < width; x++) {
        const at = y * width + x
        if (!plain[at]) continue
        let [sum, all] = [0, 0]
        for (let dx = -reach; dx <= reach; dx++) {
          const weight = along[dx + reach]
          const near = y * width + ((x + dx + width) % width)
          sum += sums[near] * weight
          all += shares[near] * weight
        }
        if (all > 1e-6) fields[at * FIELDS] += (sum / all - fields[at * FIELDS]) * plain[at]
      }
    }
  }
  smoothPlains(3.5)

  // A river is drawn as an outline too, along one bank and back along the other. Halfway between those is its middle. It
  // starts at the sea. First the ones others run into, and of those the longest.
  const parents = new Map((JSON.parse(sections[32]) as { i: number; parent: number }[]).map(({ i, parent }) => [`river${i}`, `river${parent}`]))
  const isInto = (id: string): number => (parents.has(id) && parents.get(id) !== id ? 1 + isInto(parents.get(id)!) : 0)
  const courses = [...drawing.matchAll(/<path id="(river\d+)"/g)]
    .flatMap(([, id]) =>
      outlines(pathOf(id)).map((line) => {
        const course = line.slice(0, Math.floor(line.length / 2)).map(([x, y], i): [number, number, number] => {
          const [ox, oy] = line[line.length - 1 - i]
          return [(x + ox) / 2, (y + oy) / 2, Math.hypot(x - ox, y - oy) / 2]
        })
        const long = course.reduce((sum, [x, y], n) => sum + (n ? Math.hypot(x - course[n - 1][0], y - course[n - 1][1]) : 0), 0)
        return { course: course.reverse(), after: isInto(id), long }
      }),
    )
    .sort((a, b) => a.after - b.after || b.long - a.long)
    .map(({ course }) => course)
  // Large rivers wore the hills around them down: a wide, gentle valley. Not through our own mountain ranges, those are
  // younger than the map. A river that would have to go through one begins behind it.
  for (const course of courses) {
    let low = Infinity
    course.forEach(([x, y, half], n) => {
      if (fieldAt(6, x, y) < 0.3) return
      low = Math.min(low, fieldAt(0, x, y) - fieldAt(9, x, y))
      if (n % 2) return
      const across = Math.cos(Math.PI / 2 - (y / height) * Math.PI)
      const steep = 0.9 - smooth(0.05, 0.6, half) * 0.5
      const reach = 14
      for (let py = Math.max(0, Math.floor(y - reach)); py <= Math.min(height - 1, y + reach); py++) {
        for (let px = Math.floor(x - reach / across); px <= x + reach / across; px++) {
          const at = (py * width + ((px + width) % width)) * FIELDS
          const far = Math.hypot((px - x) * across, py - y)
          const most = low + 0.6 + far * steep * (0.8 + Math.min(1, far / reach))
          if (far > reach || fields[at + 9] > 2 || fields[at] <= most) continue
          fields[at] = most
        }
      }
    })
  }

  // ---------- Mountains, small rivers and lakes ----------

  /** The mountains at a place, and how high it is with them. */
  function heightAt(x: number, y: number, small: number, peaks: number): { up: number; relief: Relief } {
    const h = fieldAt(0, x, y) - 20
    const parts = h > 8 ? groundsAt(x, y) : null
    const highland = parts ? highlandShare(parts) : 0
    const [lon, lat] = [(x / width) * 2 * Math.PI, Math.PI / 2 - (y / height) * Math.PI]
    const relief = reliefAt(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat), h, fieldAt(9, x, y), parts && highland ? highlandOf(parts) : null, peaks)
    return { up: withHills(h, fieldAt(9, x, y), highland, (octaves, frequency) => bumps(x, y, octaves, frequency), small) + relief.rise, relief }
  }
  const up = new Float32Array(width * height)
  const borderGroup = drawing.slice(drawing.indexOf('<g id="stateBorders"'))
  /** The borders between regions as the generator has them: jagged, along its cells. */
  const oldBorders = [...borderGroup.slice(0, borderGroup.indexOf('</g>')).matchAll(/\sd="([^"]*)"/g)].flatMap(([, path]) =>
    path.split('M').filter((line) => line.trim()).map((line) => [...line.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]): Point => [Number(x), Number(y)])),
  )
  const trench = new Float32Array(width * height)
  for (const line of oldBorders) {
    // In bends, like rivers do.
    const bends = smoothed(evenly(line, 1), 60).map(([x, y]): Point => [x + bump(x / 9, y / 9, 4.5) * 4 + bump(x / 4, y / 4, 7.5) * 1.5, y + bump(x / 9, y / 9, 12.5) * 4 + bump(x / 4, y / 4, 15.5) * 1.5])
    for (const [bx, by] of evenly(bends, 0.5)) {
      for (let y = Math.round(by) - 5; y <= by + 5; y++) for (let x = Math.round(bx) - 5; x <= bx + 5; x++) trench[y * width + x] = Math.max(trench[y * width + x], Math.exp(-((Math.hypot(x - bx, y - by) / 2) ** 2)))
    }
  }
  /** With a point about every so many pixels. */
  function evenly(line: Point[], far: number): Point[] {
    return line.flatMap((to, n): Point[] => {
      if (!n) return [to]
      const from = line[n - 1]
      const steps = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / far))
      return Array.from({ length: steps }, (_, k): Point => [from[0] + ((to[0] - from[0]) * (k + 1)) / steps, from[1] + ((to[1] - from[1]) * (k + 1)) / steps])
    })
  }
  /** From 0 to 1, and in between around its edge. */
  const onPeninsula = (x: number, y: number) => {
    const [lat, lon] = [90 - (y / height) * 180, (x / width) * 360 - 180]
    return smooth(7.4, 8.4, lat) * smooth(26, 25, lat) * smooth(-20.5, -19.5, lon) * smooth(15.5, 14, lon)
  }
  const { rivers: courseOf, lakes, falls } = drainLand()
  /** 8 numbers for each short line of a river: x, y, half its width and the level of the water, twice. The map's own come first. */
  const linesOf = (all: River[]) => all.flatMap(({ points }) => points.slice(1).flatMap((to, n) => [points[n], to].flatMap(({ x, y, half, level }) => [x, y, half, level])))
  const mapRivers = linesOf(courseOf.filter(({ isMain }) => isMain)).length
  const rivers = [...linesOf(courseOf.filter(({ isMain }) => isMain)), ...linesOf(courseOf.filter(({ isMain }) => !isMain))]
  function drainLand() {
    const FINER = 2
    const [wide, high] = [width * FINER, height * FINER]
    const [ground, rain] = [new Float32Array(wide * high), new Float32Array(wide * high)]
    const [isSea, lakeOf] = [new Uint8Array(wide * high), new Uint8Array(wide * high)]
    const DRY = [GROUNDS.indexOf('savanna'), GROUNDS.indexOf('desert')]
    const spots = sites.map(({ lat, lon }): Point => [((lon + 180) / 360) * width, ((90 - lat) / 180) * height])
    const toCity = (x: number, y: number) => spots.reduce((least, [cx, cy]) => Math.min(least, Math.hypot((cx - x) * Math.cos(Math.PI / 2 - (y / height) * Math.PI), cy - y)), Infinity)
    for (let cy = 0; cy < high; cy++) {
      const y = cy / FINER
      const across = Math.cos(Math.PI / 2 - ((y + 0.5) / height) * Math.PI)
      for (let cx = 0; cx < wide; cx++) {
        const x = cx / FINER
        const i = cy * wide + cx
        const p = Math.min(H - 1, y * SCALE) * W + x * SCALE
        if (land[p] < 128 || y < NORTH) {
          isSea[i] = 1
          continue
        }
        if (water[p] > 127) lakeOf[i] = 255
        const parts = groundsAt(x, y)
        const m = Math.floor(y) * width + Math.floor(x)
        const h = fieldAt(0, x, y) - 20
        // In plains water follows hollows that are too small to see, and stands in some of them. The land goes down to it later.
        const plain = plainShare(h, fieldAt(9, x, y), h > 8 ? highlandShare(parts) : 0)
        ground[i] = heightAt(x, y, 5, 5).up - plain * (0.5 - bumps(x, y, 5, 45) * 0.5) * (1.2 + Math.max(0, h) * 0.3)
        // And a few basins, for lakes.
        ground[i] -= plain * smooth(0.34, 0.52, bumps(x + 700, y, 2, 62)) * 2.6
        // The most rain falls in the mountains.
        rain[i] = (across * (0.35 + wetness[m] * 0.75) * (1 + fields[m * FIELDS + 9] * 0.06) * (1 - parts[DRY[0]] * 0.5 - parts[DRY[1]] * 0.75)) / FINER ** 2
        // Along the old borders the land is a bit lower, so rivers like to run there, and the new borders can follow those.
        if (trench[m]) {
          ground[i] -= trench[m] * 4 * (1 - highlandShare(parts)) * smooth(6, 0, fields[m * FIELDS + 9])
          rain[i] *= 1 + trench[m] * 2
        }
      }
    }
    // Each lake its own number.
    let count = 0
    for (let i = 0; i < lakeOf.length; i++) {
      if (lakeOf[i] !== 255) continue
      count++
      lakeOf[i] = count
      for (const lake = [i]; lake.length; ) {
        const at = lake.pop()!
        for (const j of [at - 1, at + 1, at - wide, at + wide, at - wide - 1, at - wide + 1, at + wide - 1, at + wide + 1]) {
          if (lakeOf[j] !== 255) continue
          lakeOf[j] = count
          lake.push(j)
        }
      }
    }
    const made = drain({
      width: wide,
      height: high,
      finer: FINER,
      up: ground,
      rain,
      isSea,
      lakeOf,
      courses,
      // The Orion Peninsula has more detail than the rest of the world, so smaller rivers too.
      enoughAt: (x, y) => 75 - 47 * onPeninsula(x, y),
      // Not on small islands and capes.
      lakeAt: (x, y) => fieldAt(6, x, y) > 0.88 && wetness[Math.floor(y) * width + Math.floor(x)] * (1 - groundsAt(x, y)[DRY[1]]) > 0.25,
      // Small rivers go around a city.
      avoid: (x, y) => Math.max(0, 5 - toCity(x, y)) * 6,
      // Rivers cut deep into the Highlands, but not through a range.
      gorgeAt: (x, y) => (fieldAt(9, x, y) > 3 ? 200 : 900),
      // Cities are drawn for the river they have.
      freeAt: (x, y) => smooth(6, 12, toCity(x, y)),
      // Many in the young river between Manchin and Junggo, where it comes down from the Highlands. Elsewhere only the higher ones.
      fallFrom: (x, y) => (x > 1230 && x < 1262 && y > 405 && y < 462 ? 16 : 85),
    })
    const kilometres = (all: River[]) => Math.round(all.reduce((sum, { points }) => sum + points.length * 0.2 * scale, 0))
    console.log(`${islets.length} small islands, ${count} + ${made.lakes.length} lakes, ${made.rivers.length} rivers of ${kilometres(made.rivers)} km together, and ${made.falls.length} waterfalls.`)
    // Never draw a river that doesn't make sense.
    const isWater = (x: number, y: number) => {
      const i = Math.round(y * FINER) * wide + Math.round(x * FINER)
      return [0, -1, 1, -wide, wide].some((d) => isSea[i + d] || lakeOf[i + d]) || made.lakes.some((line) => line.some(([lx, ly]) => Math.hypot(lx - x, ly - y) < 1.5))
    }
    const { wrong } = audit(made.rivers, isWater)
    if (wrong.length) console.warn(`${wrong.length} rivers are wrong:\n${wrong.slice(0, 20).join('\n')}`)
    return made
  }
  // Plains go down to their rivers slowly, from far away: no river there has walls along it. Between two rivers it goes from
  // the one's height to the other's.
  {
    const reach = 16
    const [sums, levels, weights, nearest] = [new Float64Array(width * height), new Float64Array(width * height), new Float64Array(width * height), new Float32Array(width * height).fill(reach)]
    for (const { points } of courseOf) {
      for (let n = 0; n < points.length; n += 8) {
        const { x, y, level } = points[n]
        const across = Math.cos(Math.PI / 2 - (y / height) * Math.PI)
        for (let py = Math.max(Math.ceil(NORTH), Math.ceil(y - reach)); py <= Math.min(height - 1, y + reach); py++) {
          for (let px = Math.ceil(x - reach / across); px <= x + reach / across; px++) {
            const at = py * width + ((px + width) % width)
            const far = Math.sqrt(((px - x) * across) ** 2 + (py - y) ** 2)
            if (far >= reach) continue
            // Slower close to the river, and where it's low.
            const most = level + 20.4 + far * (0.12 + 0.02 * far + Math.max(0, level) * 0.01)
            const weight = (1 - far / reach) ** 2 / (far * far + 0.4) ** 2
            sums[at] += most * weight
            levels[at] += level * weight
            weights[at] += weight
            if (far < nearest[at]) nearest[at] = far
          }
        }
      }
    }
    for (let at = 0; at < weights.length; at++) {
      if (!weights[at] || fields[at * FIELDS + 6] < 0.2) continue
      const plain = plainAt(at)
      if (!plain) continue
      const [x, y] = [at % width, Math.floor(at / width)]
      // With the hills that come on top of it: close to a river those are lower too.
      const hills = (heightAt(x, y, 3, 3).up - (fields[at * FIELDS] - 20)) * smooth(7, 2, nearest[at])
      const over = fields[at * FIELDS] + hills - sums[at] / weights[at]
      if (over > 0) fields[at * FIELDS] -= over * plain * smooth(1, 0.45, nearest[at] / reach)
      // Nor is a river ever higher than the land next to it.
      const under = levels[at] / weights[at] + 20.2 - fields[at * FIELDS] - hills
      if (under > 0) fields[at * FIELDS] += under * plain * smooth(4, 2, nearest[at])
    }
    smoothPlains(0.8)
    // The borders and the lines of equal height come from this one.
    for (let y = Math.ceil(NORTH); y < height; y++) for (let x = 0; x < width; x++) if (land[y * SCALE * W + x * SCALE] > 127) up[y * width + x] = heightAt(x, y, 5, 5).up
  }
  fill(water, lakes)
  // How far each pixel is from the nearest river, from 0 to 255 for VALLEY, and how high the water is there.
  const [banksAway, waterLevel] = [new Uint8Array(W * H).fill(255), new Float32Array(W * H)]
  for (let n = 0; n < rivers.length; n += 8) {
    const [ax, ay, aw, al, bx, by, bw, bl] = rivers.slice(n, n + 8).map((part, k) => (k % 4 === 3 ? part : part * SCALE))
    const KM = scale / SCALE
    const reach = VALLEY / KM + Math.max(aw, bw)
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - reach)); y <= Math.min(H - 1, Math.max(ay, by) + reach); y++) {
      const across = Math.max(0.1, Math.cos(Math.PI / 2 - (y / H) * Math.PI))
      const [dx, dy] = [(bx - ax) * across, by - ay]
      const long = dx * dx + dy * dy || 1
      for (let x = Math.floor(Math.min(ax, bx) - reach / across); x <= Math.max(ax, bx) + reach / across; x++) {
        const t = Math.min(1, Math.max(0, ((x - ax) * across * dx + (y - ay) * dy) / long))
        const half = aw + (bw - aw) * t
        const away = Math.hypot((x - ax) * across - dx * t, y - ay - dy * t)
        const at = y * W + ((x + W) % W)
        // Most are narrower than a pixel here: then they're only a hint of one.
        const covered = Math.max(Math.min(1, Math.max(0, 1.15 - away)) * Math.min(0.85, 0.2 + half * 2.6), Math.min(1, Math.max(0, half + 0.5 - away)) * 0.9)
        if (covered) water[at] = Math.max(water[at], covered * 255)
        const bank = (Math.max(0, away - half) * KM * 254) / VALLEY
        if (bank >= banksAway[at]) continue
        banksAway[at] = bank
        waterLevel[at] = al + (bl - al) * t
      }
    }
  }
  /** The height at a pixel of the drawing, with the valleys of its rivers. */
  const inValley = (h: number, p: number) => (banksAway[p] < 255 ? carved(h, waterLevel[p], (banksAway[p] * VALLEY) / 254) : h)
  for (let i = 0; i < up.length; i++) {
    const p = Math.floor(i / width) * SCALE * W + (i % width) * SCALE
    if (land[p] > 127) up[i] = inValley(up[i], p)
  }
  plantForests()

  /**
   * Where the forests are, and where it's open: field 7, above 0 for forest. They have reasons to be where they are. Hills are
   * wooded, and so are wet coasts and the banks of rivers, but the wide valleys of large rivers are open: that's where
   * people farm. High up it's too bare. Dry land only has trees along the water and in the hills. Field 8 is how close to
   * a river it is.
   */
  function plantForests() {
    /** How close each pixel is to a river: right on its banks, and in the valley of a large one. From 0 to 1. */
    const [banks, valleys] = [new Float32Array(width * height), new Float32Array(width * height)]
    for (let n = 0; n < rivers.length; n += 8) {
      const [ax, ay, aw, , bx, by, bw] = rivers.slice(n, n + 7)
      const large = smooth(0.06, 0.3, Math.max(aw, bw))
      // A valley is much wider than its banks: cut off too early, the forest around it would have straight edges.
      const REACH = n < mapRivers || large ? 18 : 4
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - REACH)); y <= Math.min(height - 1, Math.max(ay, by) + REACH); y++) {
        const across = Math.cos(Math.PI / 2 - (y / height) * Math.PI)
        for (let x = Math.floor(Math.min(ax, bx) - REACH / across); x <= Math.max(ax, bx) + REACH / across; x++) {
          const [dx, dy] = [(bx - ax) * across, by - ay]
          const [px, py] = [(x - ax) * across, y - ay]
          const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)))
          const away = Math.hypot(px - dx * t, py - dy * t)
          const at = y * width + ((x + width) % width)
          banks[at] = Math.max(banks[at], Math.exp(-((away / (1.1 + large * 0.9)) ** 2)) * (n < mapRivers ? 1 : 0.7))
          valleys[at] = Math.max(valleys[at], Math.exp(-((away / 7.5) ** 2)) * large)
        }
      }
    }
    // What each people's land is like, with gradual borders.
    let own = Float32Array.from({ length: width * height }, (_, i) => {
      const p = (Math.floor(i / width) * SCALE + 2) * W + (i % width) * SCALE + 2
      return cultures[owners[p] - 1]?.forest ?? 0
    })
    for (let pass = 0; pass < 2; pass++) own = blur(blur(own, width, height, 1, width, 5), height, width, width, 1, 5)
    const lush = GROUNDS.indexOf('lush')
    const [savanna, desert, tropical] = [GROUNDS.indexOf('savanna'), GROUNDS.indexOf('desert'), GROUNDS.indexOf('tropical')]
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x
        const [h, near] = [fields[i * FIELDS], fields[i * FIELDS + 6]]
        const [bank, valley, wet] = [banks[i], valleys[i], wetness[i]]
        const hills = smooth(25, 34, h) * (1 - smooth(46, 60, h))
        const coast = smooth(0.95, 0.5, near)
        // Some regions just have more than others: wide, slow bumps. Bent, or their edges run straight along the grid.
        const region = bumps(x + bumps(x, y, 4, 16) * 45, y + bumps(x + 300, y, 4, 16) * 45, 3, 9)
        const parts = groundsAt(x, y)
        const usual = -0.02 + hills * 0.4 + (wet - 0.6) * 0.35 + bank * 0.25 - valley * 0.4 + coast * 0.08 + region * 0.8
        fields[i * FIELDS + 7] =
          own[i] +
          (parts[lush] + parts[GROUNDS.length]) * usual +
          parts[savanna] * (-0.62 + bank * 0.75 + hills * 0.3 + region * 0.3) +
          parts[desert] * -0.8 +
          highlandShare(parts) * (bank * 0.4 + region * 0.7) +
          parts[tropical] * (0.02 + bank * 0.35 + coast * 0.3 + (wet - 0.5) * 0.4 - hills * 0.2 - valley * 0.15 + region * 0.9)
        fields[i * FIELDS + 8] = bank
        // Where forests do well, so does the grass.
        const green = Math.min(0.6, Math.max(0, own[i]) * 2.2) * smooth(-4, 6, fields[i * FIELDS + 5])
        fields.set(mix([fields[i * FIELDS + 1], fields[i * FIELDS + 2], fields[i * FIELDS + 3]], MEADOW, green), i * FIELDS + 1)
      }
    }
  }

  /** A field between the map's pixels. */
  function fieldAt(n: number, x: number, y: number): number {
    const [fx, fy] = [Math.max(0, x), Math.min(height - 1.001, Math.max(0, y))]
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
    const at = (dx: number, dy: number) => fields[((iy + dy) * width + ((ix + dx) % width)) * FIELDS + n]
    const [px, py] = [fx - ix, fy - iy]
    return (at(0, 0) * (1 - px) + at(1, 0) * px) * (1 - py) + (at(0, 1) * (1 - px) + at(1, 1) * px) * py
  }

  // ---------- Borders ----------

  const { borders, regionsOf } = drawBorders()
  /** Moves the borders of regions, and the outlines of whose land it is with them, to rivers, ridges and the edge of the Highlands. */
  function drawBorders() {
    // Which region each part of a continent is in: everything around a region's own name, up to the old borders.
    const regions = (readData('atlas') as { id: string; kind: string; in?: string; lat: number; lon: number }[]).filter(({ kind }) => kind === 'region')
    const wall = new Uint8Array(W * H)
    for (const line of oldBorders) {
      // Ends at the coast stick out a bit, to be sure they get there.
      const out = (a: Point, b: Point): Point => [a[0] + ((a[0] - b[0]) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1)) * 5, a[1] + ((a[1] - b[1]) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1)) * 5]
      const isMeeting = (at: Point) => oldBorders.some((other) => other !== line && [other[0], other[other.length - 1]].some((end) => Math.hypot(end[0] - at[0], end[1] - at[1]) < 0.5))
      const [first, last] = [line[0], line[line.length - 1]]
      const whole = [...(isMeeting(first) ? [] : [out(first, line[1])]), ...line, ...(isMeeting(last) ? [] : [out(last, line[line.length - 2])])]
      for (const [x, y] of evenly(whole, 0.1)) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) wall[(Math.floor(y * SCALE) + dy) * W + Math.floor(x * SCALE) + dx] = 1
    }
    const region = new Uint8Array(W * H)
    let front: number[] = []
    regions.forEach(({ lat, lon, in: continent }, n) => {
      if (!continent) return
      const at = Math.round(((90 - lat) / 180) * H) * W + Math.round(((lon + 180) / 360) * W)
      region[at] = n + 1
      front.push(at)
    })
    for (const through of [0, 1]) {
      // First up to the walls, then what's under them, and capes that are cut off by one.
      if (through) for (let i = 0; i < region.length; i++) if (region[i]) front.push(i)
      for (let steps = 0; front.length && (!through || steps < 60); steps++) {
        const next: number[] = []
        for (const i of front) {
          for (const j of [i - 1, i + 1, i - W, i + W]) {
            if (j < 0 || j >= region.length || region[j] || land[j] < 128 || (!through && wall[j])) continue
            region[j] = region[i]
            next.push(j)
          }
        }
        front = next
      }
    }

    // The rugged land in the south, where the dwarves live, is all part of the Highlands: as far as it goes on from there.
    const highlands = regions.findIndex(({ id }) => id === 'highlands') + 1
    const isRugged = new Uint8Array(width * height)
    {
      const south = ((90 - 14) / 180) * height
      const inside: number[] = []
      for (let y = Math.floor(south); y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x
          if (region[(y * SCALE + 2) * W + x * SCALE + 2] !== highlands || highlandShare(groundsAt(x, y)) < 0.5) continue
          isRugged[i] = 1
          inside.push(i)
        }
      }
      while (inside.length) {
        const i = inside.pop()!
        for (const j of [i - 1, i + 1, i - width, i + width]) {
          if (isRugged[j] || j < south * width || highlandShare(groundsAt(j % width, Math.floor(j / width))) < 0.5) continue
          isRugged[j] = 1
          inside.push(j)
        }
      }
    }
    /** Makes it so. Again after the borders have moved, in case one of those went back through it to a river. */
    const keepRugged = (areas: Uint8Array | Uint16Array) => {
      for (let i = 0; i < areas.length; i++) if (areas[i] && land[i] > 127 && isRugged[Math.floor(i / W / SCALE) * width + Math.floor((i % W) / SCALE)] && highlandShare(groundsAt((i % W) / SCALE, Math.floor(i / W) / SCALE)) >= 0.5) areas[i] = highlands
    }
    keepRugged(region)

    // Rivers are hard to cross, and so are mountains and the edge of the Highlands.
    const river = new Float32Array(W * H)
    for (let n = 0; n < rivers.length; n += 8) {
      const [ax, ay, aw, , bx, by, bw] = rivers.slice(n, n + 7)
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * SCALE * 2) + 1
      const strong = 25 + 575 * smooth(0.012, 0.06, Math.max(aw, bw))
      for (let k = 0; k <= steps; k++) {
        const at = Math.round((ay + ((by - ay) * k) / steps) * SCALE) * W + ((Math.round((ax + ((bx - ax) * k) / steps) * SCALE) + W) % W)
        river[at] = Math.max(river[at], strong)
      }
    }
    const rough = new Float32Array(width * height)
    /** How much higher it is than the land around: only the crest of a ridge counts, not everything that's high. */
    const crestAt = (x: number, y: number) => {
      let [sum, count] = [0, 0]
      for (let dy = -8; dy <= 8; dy += 2) {
        for (let dx = -8; dx <= 8; dx += 2) {
          if (y + dy < 0 || y + dy >= height) continue
          sum += Math.max(0, up[(y + dy) * width + ((x + dx + width) % width)])
          count++
        }
      }
      return Math.max(0, up[y * width + x] - sum / count - 1)
    }
    for (let y = Math.ceil(NORTH); y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x
        if (fields[i * FIELDS + 6] < 0.3) continue
        const share = highlandShare(groundsAt(x, y))
        rough[i] = crestAt(x, y) * (share > 0.7 ? 0.1 : 0.7) + fields[i * FIELDS + 9] * 1.2 + 40 * Math.max(0, 1 - Math.abs(share - 0.48) * 10)
      }
    }
    const hard = (i: number) => river[i] + rough[Math.floor(i / W / SCALE) * width + Math.floor((i % W) / SCALE)]
    // Regions first, whoever lives there: a people with just a narrow strip of one shouldn't move its border.
    const areas = Uint16Array.from(region)
    regrow({ width: W, height: H, areas, land, most: 13 * SCALE, hard })
    for (const { between, through } of COURSES) {
      const onRiver = new Set(courseOf.flatMap(({ points }) => points.map(({ x, y }) => Math.round(y) * width + Math.round(x))))
      const points = through.map(([north, east]): Point => [((east + 180) / 360) * width, ((90 - north) / 180) * height])
      const course = courseThrough(points, width, height, (i) => (onRiver.has(i) ? 0.35 : 1 / (1 + rough[i] * 0.15)))
      const isLine = new Uint8Array(W * H)
      for (const [x, y] of evenly(smoothed(course, 4), 0.1)) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) isLine[(Math.floor(y * SCALE) + dy) * W + Math.floor(x * SCALE) + dx] = 1
      const seeds = between.map((id) => {
        const { lat, lon } = regions.find((region) => region.id === id)!
        return Math.round(((90 - lat) / 180) * H) * W + Math.round(((lon + 180) / 360) * W)
      }) as [number, number]
      divide({ width: W, height: H, areas, land }, seeds, isLine)
    }
    keepRugged(areas)
    withoutLoose({ width: W, height: H, areas, land, most: 100 * SCALE ** 2 })
    // Then the peoples. Hardly anyone crosses the border of a region, so where those were the same, they still are.
    const theirs = Uint16Array.from(owners, (owner, i) => (i >= W * northern && owner !== NOBODY ? owner : 0))
    const isBorder = (i: number) => areas[i] > 0 && [i - 1, i + 1, i - W, i + W].some((j) => areas[j] > 0 && areas[j] !== areas[i])
    regrow({ width: W, height: H, areas: theirs, land, most: 8 * SCALE, hard: (i) => hard(i) + (isBorder(i) ? 500 : 0), also: (i) => areas[i] !== region[i] })
    for (let i = 0; i < theirs.length; i++) if (theirs[i]) owners[i] = theirs[i]

    // Which river is nearest, and where along it.
    const near = new Map<number, [number, number][]>()
    courseOf.forEach(({ points }, river) =>
      points.forEach(({ x, y }, at) => {
        const key = Math.floor(y) * width + Math.floor(x)
        near.set(key, [...(near.get(key) ?? []), [river, at]])
      }),
    )
    const nearest = ([x, y]: Point): [number, number] | null => {
      let [least, found] = [0.6, null as [number, number] | null]
      for (let ky = Math.floor(y - 0.6); ky <= y + 0.6; ky++) {
        for (let kx = Math.floor(x - 0.6); kx <= x + 0.6; kx++) {
          for (const [river, at] of near.get(ky * width + kx) ?? []) {
            const point = courseOf[river].points[at]
            const away = Math.hypot(point.x - x, point.y - y)
            if (away < least) [least, found] = [away, [river, at]]
          }
        }
      }
      return found
    }
    const lines = linesBetween(areas, land, W, H).filter((line) => line.length > 6 * SCALE)
    const borders = lines.map((line) => ontoRivers(line.map(([x, y]): Point => [(x + 0.5) / SCALE, (y + 0.5) / SCALE]), nearest, courseOf.map(({ points }) => points), 5 * SCALE))
    const along = borders.flat().filter(({ river }) => river).length / borders.flat().length
    console.log(`${borders.length} borders, ${Math.round(along * 100)}% along rivers.`)
    return { borders, regionsOf: { areas, regions } }
  }
  // How much of each region is whose, for src/data/json/cultures.json. Islands count for the region that people lives in.
  if (process.argv.includes('--shares')) {
    const { areas, regions } = regionsOf
    const sums = regions.map(() => new Float64Array(cultures.length))
    for (let i = W * northern; i < areas.length; i++) {
      if (land[i] < 128 || !owners[i] || owners[i] === NOBODY) continue
      const lives = Object.keys(cultures[owners[i] - 1].lives)
      const n = areas[i] ? areas[i] - 1 : regions.findIndex(({ id }) => id === lives.find((id) => !areas[i] && id))
      sums[n][owners[i] - 1] += Math.cos(Math.PI / 2 - (Math.floor(i / W) / H) * Math.PI)
    }
    sums.forEach((sum, n) => {
      const all = sum.reduce((a, b) => a + b, 0)
      const km = all * ((2 * Math.PI) / W) * (Math.PI / H) * ((width * scale) / (2 * Math.PI)) ** 2
      console.log(regions[n].id, Math.round(km), JSON.stringify(Object.fromEntries([...sum].flatMap((part, c) => (part / all > 0.005 ? [[cultures[c].id, Math.round((part / all) * 100)]] : [])))))
    })
  }

  const [elevation, risen, scars, cliffs] = Array.from({ length: 4 }, () => new Float32Array(W * H))
  for (let y = 0; y < (flatToo ? H : 0); y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      if (!land[i]) continue
      if (y / SCALE < NORTH) elevation[i] = arcticHeight(x / SCALE, y / SCALE, around[i])
      else {
        const { up, relief } = heightAt(x / SCALE, y / SCALE, 5, 6)
        elevation[i] = inValley(up, i)
        risen[i] = relief.rise + elevation[i] - up
        scars[i] = relief.scar
        cliffs[i] = relief.cliff
      }
    }
  }

  // Shared, so every worker reads the same one.
  const flat = new Uint8Array(new SharedArrayBuffer(W * H * 3))
  for (let y = 0; y < (flatToo ? H : 0); y++) {
    const mapY = y / SCALE
    const latitude = 90 - (mapY / height) * 180
    // A pixel east is a shorter way near the poles: there it takes more of them.
    const short = Math.max(0.002, Math.cos((latitude * Math.PI) / 180))
    const stepEast = Math.max(1, Math.round(1 / short))
    const east = short * stepEast
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      // Open sea changes so slowly that every second pixel is enough.
      if (!land[i] && x % 2 && !land[i - 1]) {
        flat.copyWithin(i * 3, (i - 1) * 3, i * 3)
        continue
      }
      const mapX = x / SCALE
      const temperature = fieldAt(5, mapX, mapY)
      // How far out it is along the Arctic Front's coast.
      const offshore = mapY < NORTH ? smooth(0, 0.3, around[i]) : 0
      let color: Color = [0, 0, 0]
      if (land[i] < 255) {
        const depth = fieldAt(4, mapX, mapY)
        const near = mapY < NORTH ? smooth(0.2, 0.42, around[i]) * 0.5 : fieldAt(6, mapX, mapY)
        color = seaAt(mapX, mapY, depth, near, temperature)
        color = mix(color, SNOW, frozenAt(mapX, mapY, temperature, offshore))
      }
      if (land[i] > 0) {
        const at = (dx: number, dy: number) => {
          const j = Math.min(H - 1, Math.max(0, y + dy)) * W + ((x + dx + W) % W)
          return land[j] ? elevation[j] : elevation[i]
        }
        const h = mapY < NORTH ? 20 : fieldAt(0, mapX, mapY)
        let soil: Color = [fieldAt(1, mapX, mapY), fieldAt(2, mapX, mapY), fieldAt(3, mapX, mapY)]
        const parts = groundsAt(mapX, mapY)
        soil = painted(soil, parts, mapX, mapY, fieldAt(7, mapX, mapY) + edges(mapX, mapY), fieldAt(8, mapX, mapY), 0.2, 0.75, { rise: risen[i], scar: scars[i], cliff: cliffs[i] }).color
        if (mapY >= NORTH) soil = mix(varied(soil, mapX, mapY), ROCK, crags(fieldAt(9, mapX, mapY), risen[i]))
        soil = mix(soil, ROCK, mapY < NORTH ? 0 : smooth(34, 56, h + elevation[i] * 0.12) * 0.85 * (1 - highlandShare(parts)))
        if (mapY >= NORTH) soil = mix(soil, SNOW, snowAt(mapX, mapY, elevation[i], temperature) * (1 - highlandShare(parts)) * 0.92)
        const icy = parts[GROUNDS.indexOf('ice')]
        soil = mix(soil, SNOW, Math.max(ice[i] / 255, smooth(-6, -9, temperature)) * 0.92 * (1 - icy))
        // The light comes from the northwest.
        const [riseEast, riseSouth] = [(at(stepEast, 0) - at(-stepEast, 0)) / east, at(0, 1) - at(0, -1)]
        let slope = (riseEast + riseSouth) * 0.16
        if (icy > 0.5) {
          slope = icySlope(mapX, riseEast, riseSouth)
          // Too steep for snow: bare rock.
          const steep = Math.hypot(riseEast, riseSouth) + bumps(mapX, mapY, 4, 60) * 1.5
          soil = mix(soil, CLIFF, smooth(1.3, 2.7, steep) * 0.9)
        }
        const light = 1 + Math.max(-0.42, Math.min(icy > 0.5 ? 0.08 : 0.3, slope))
        soil = soil.map((part) => Math.min(255, part * light)) as Color
        if (water[i]) soil = mix(soil, icy > 0.5 ? FROZEN : RIVER, water[i] / 255)
        color = mix(color, soil, land[i] / 255)
        // A thin shore.
        if (land[i] < 255) color = mix(color, [60, 70, 66], 0.35)
      }
      flat.set(color.map((part) => Math.max(0, Math.min(255, Math.round(part)))), i * 3)
    }
  }
  // From far away a waterfall is only a white speck.
  for (const { x, y, drop } of flatToo ? falls : []) {
    const [px, py] = [Math.round(x * SCALE), Math.round(y * SCALE)]
    for (const [dx, dy, part] of [[0, 0, 0.8], [1, 0, 0.35], [-1, 0, 0.35], [0, 1, 0.35], [0, -1, 0.35]]) {
      const at = ((py + dy) * W + px + dx) * 3
      flat.set(mix([flat[at], flat[at + 1], flat[at + 2]], SNOW, part * smooth(0, 90, drop)), at)
    }
  }

  // ---------- Lines of equal height ----------

  for (let y = 0; y < NORTH; y++) for (let x = 0; x < width; x++) if (land[y * SCALE * W + x * SCALE] > 127) up[y * width + x] = arcticHeight(x, y, around[y * SCALE * W + x * SCALE])
  /** As the generator has it: metres above the sea. At sea, below 0. */
  const metres = Float32Array.from(up, (h, i) => (land[Math.floor(i / width) * SCALE * W + (i % width) * SCALE] > 127 ? metresOf(h) : -50))
  const heightLines: [number, Point[]][] = []
  for (let level = HEIGHT_STEP; level < 5000; level += HEIGHT_STEP) {
    for (const line of linesAt(metres, width, height, level)) if (line.length > 9) heightLines.push([level, simpler(line, 0.12)])
  }

  let north = 0
  for (let p = 0; p < W * northern; p++) north += (land[p] / 255) * Math.cos(Math.PI / 2 - (Math.floor(p / W) / H) * Math.PI)
  const round = (width * scale) / (2 * Math.PI)
  console.log(`The Arctic Front: ${Math.round((north * ((2 * Math.PI) / W) * (Math.PI / H) * round * round) / 1000)},000 km².`)

  // For the closer images: the lines themselves, instead of a drawing of them.
  const around4 = (lines: Point[][]) => lines.flatMap((line) => line.flatMap(([x, y], i) => [x, y, ...line[(i + 1) % line.length]]))
  const outlinesOf = (isLakes: boolean) =>
    around4(features.filter(({ type }) => type !== 'ocean' && (type === 'lake') === isLakes).flatMap(({ i }) => outlines(pathOf(`feature_${i}`))).concat(isLakes ? lakes : islets.map(({ outline }) => outline)))
  // The closer images have a more precise coast, so whose land it is goes on a bit into the sea.
  const beyond = new Uint8Array(new SharedArrayBuffer(W * H))
  beyond.set(owners.map((owner) => (owner === NOBODY ? 0 : owner)))
  const map = { width, height, scale, fields, shares: shares.map(shared), coasts: shared(outlinesOf(false)), lakes: shared(outlinesOf(true)), rivers: shared(rivers), falls: shared(falls.flatMap(({ x, y, half, east, south, drop }) => [x, y, half, east, south, drop])), owners: beyond, inland: around, ice, finer: SCALE }
  return { flat, owners: ofLand(), W, H, borders, heightLines, map }

  /** Only on land, and only of cultures. */
  function ofLand() {
    for (let p = 0; p < owners.length; p++) if (land[p] < 128 || owners[p] === NOBODY) owners[p] = 0
    return owners
  }
}

// ---------- The tiles ----------

/** What every worker gets. */
interface Shared extends Drawing {
  cities: CityDrawing[]
  sites: Site[]
  paths: Path[]
  /** Leave the images of the land as they are. */
  noLand: boolean
}
/** What a worker does at once: all of a face, or a few of the closer images. */
type Work = { face: number } | { tiles: Tile[] }

const colors = cultures.map(({ color }) => hex(color))

/** A tile's files. Close by there's no image of whose land it is: the one further out is good enough. Returns how many bytes they are. */
function write(tile: Tile, pixels: Uint8Array, whose: Uint8Array, noLand: boolean): number {
  const land = noLand ? [] : jpeg(pixels, SIZE)
  if (!noLand) writeFileSync(new URL(`tiles/${tilePath(tile)}.jpg`, OUT), land as Uint8Array)
  if (tile.level >= OVERLAY_LEVELS) return land.length
  const theirs = png(whose, SIZE)
  writeFileSync(new URL(`cultures/${tilePath(tile)}.png`, OUT), theirs)
  return land.length + theirs.length
}

/** Paints some of the closer images. Returns how many bytes they are. */
function paint(tiles: Tile[], { map, cities, sites, paths, noLand }: Shared): number {
  const { paintTile } = createDetail(map, cities, sites, paths)
  return tiles.reduce((bytes, tile) => {
    const { pixels, owners } = paintTile(tile, SIZE)
    const whose = new Uint8Array(SIZE * SIZE * 4)
    owners.forEach((owner, i) => {
      if (owner) whose.set([...colors[owner - 1], 255], i * 4)
    })
    return bytes + write(tile, pixels, whose, noLand)
  }, 0)
}

/** Cuts one face's tiles, at every level of the whole globe. Returns how many bytes they are. */
function cutFace(face: number, { flat, owners, W, H, noLand }: Shared): number {
  let bytes = 0
  for (let level = 0; level < FLAT_LEVELS; level++) {
    // Further out, a pixel covers more of the drawing: the average of what's in it.
    const samples = 2 ** (FLAT_LEVELS - 1 - level)
    for (let ty = 0; ty < 2 ** level; ty++) {
      for (let tx = 0; tx < 2 ** level; tx++) {
        const tile = { level, face, x: tx, y: ty }
        const pixels = new Uint8Array(SIZE * SIZE * 3)
        const whose = new Uint8Array(SIZE * SIZE * 4)
        for (let py = 0; py < SIZE; py++) {
          for (let px = 0; px < SIZE; px++) {
            const sum = [0, 0, 0]
            const theirs = [0, 0, 0, 0]
            for (let s = 0; s < samples * samples; s++) {
              // The first and last pixel are on the tile's edge, and the same as its neighbour's: no seams. The top of
              // the image is v = 1.
              const inside = (at: number, n: number) => Math.min(1, Math.max(0, (at + (n + 0.5) / samples - 0.5) / (SIZE - 1)))
              const { lat, lon } = tileToLatLon(tile, inside(px, s % samples), 1 - inside(py, Math.floor(s / samples)))
              const fx = ((lon + 180) / 360) * W
              const fy = Math.min(H - 1.001, Math.max(0, ((90 - lat) / 180) * H))
              const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
              const [ax, ay] = [fx - ix, fy - iy]
              // The four pixels around it, each for as much as it's near.
              const [left, right] = [ix % W, (ix + 1) % W]
              const [a, b, c, d] = [(iy * W + left) * 3, (iy * W + right) * 3, ((iy + 1) * W + left) * 3, ((iy + 1) * W + right) * 3]
              const [wa, wb, wc, wd] = [(1 - ax) * (1 - ay), ax * (1 - ay), (1 - ax) * ay, ax * ay]
              for (let n = 0; n < 3; n++) sum[n] += flat[a + n] * wa + flat[b + n] * wb + flat[c + n] * wc + flat[d + n] * wd
              const owner = owners[Math.round(fy) * W + (Math.round(fx) % W)]
              if (owner) {
                for (let n = 0; n < 3; n++) theirs[n] += colors[owner - 1][n]
                theirs[3]++
              }
            }
            pixels.set(sum.map((part) => Math.round(part / (samples * samples))), (py * SIZE + px) * 3)
            if (theirs[3]) {
              const [red, green, blue] = theirs.map((part) => Math.round(part / theirs[3]))
              whose.set([red, green, blue, Math.round((theirs[3] / (samples * samples)) * 255)], (py * SIZE + px) * 4)
            }
          }
        }
        bytes += write(tile, pixels, whose, noLand)
      }
    }
  }
  return bytes
}

// ---------- The borders ----------

/** A border as [north, east] in degrees. Along a river it gets all of the bends that river has in the closer images. */
function inDegrees(line: BorderPoint[], { width, height }: MapData, straightened: (x: number, y: number) => [number, number]): number[][] {
  const degrees = ([x, y]: Point, digits: number) => [90 - (y / height) * 180, (x / width) * 360 - 180].map((part) => Number(part.toFixed(digits)))
  return line.flatMap(({ at, river }, i) => {
    // Every second kilometre or so is enough where there's no river.
    if (!river) return i % 4 && i < line.length - 1 && !line[i + 1].river && !line[i - 1]?.river ? [] : [degrees(at, 3)]
    if (!line[i - 1]?.river) return [degrees(straightened(...at), 4)]
    const from = line[i - 1].at
    // A point for about every 200 metres.
    const steps = Math.max(1, Math.round(Math.hypot(at[0] - from[0], at[1] - from[1]) / 0.1))
    return Array.from({ length: steps }, (_, n) => {
      const part = (n + 1) / steps
      return degrees(straightened(from[0] + (at[0] - from[0]) * part, from[1] + (at[1] - from[1]) * part), 4)
    })
  })
}

// ---------- The work ----------

if (isMainThread) {
  const began = performance.now()
  const seconds = () => `${Math.round((performance.now() - began) / 1000)} s`
  // One area, or everything.
  const only = process.argv.slice(2).find((word) => !word.startsWith('--'))?.toLowerCase()
  const onlyPaths = process.argv.includes('--paths')
  /** Only the borders, and whose land it is. */
  const noLand = process.argv.includes('--borders')
  console.log('Drawing the world…')
  const areas = readData('atlas-details') as (Omit<DetailArea, 'around' | 'along'> & { name: string; around?: string; along?: string })[]
  const places = readData('atlas') as (City & { kind: string })[]
  const sites = places.filter(({ kind }) => kind === 'city')
  // The river that begins in Storholm is there already: it shouldn't stay away from it.
  const world = drawWorld(!only && !onlyPaths, sites.filter(({ id }) => id !== 'storholm'))
  const surveyed = createDetail(world.map, [], sites)
  const { dryAround, straightened, KM_PER_DEGREE } = surveyed

  type Kept = Path & { id: string; name: string; through: (string | [number, number])[] }
  let paths = readData('atlas-paths') as Kept[]
  const surveyOf = (line: [number, number][]) => {
    const [norths, easts] = [line.map(([north]) => north), line.map(([, east]) => east)]
    return surveyed.survey(Math.min(...norths) - 2, Math.max(...norths) + 2, Math.min(...easts) - 2, Math.max(...easts) + 2)
  }
  if (onlyPaths) {
    const laid: Kept[] = []
    for (const { id, name, surface, wide, through } of paths) {
      const known = through.flatMap((stop) => (typeof stop === 'string' ? (places.find((place) => place.id === stop) ?? []) : { lat: stop[0], lon: stop[1] }))
      const surveyHere = surveyOf(known.map(({ lat, lon }) => [lat, lon]))
      const stops = through.map((stop): [number, number] => {
        if (typeof stop !== 'string') return stop
        // Another path, that has been laid already.
        const other = laid.find((path) => path.id === stop)
        if (other) return meeting([known[0].lat, known[0].lon], other.line, surveyHere, KM_PER_DEGREE)
        const place = places.find((other) => other.id === stop)
        if (!place) throw new Error(`${name} goes through ${stop}, but that isn't in atlas.json.`)
        return [place.lat, place.lon]
      })
      const path = layPath(stops, surveyHere, KM_PER_DEGREE)
      console.log(`${name}: ${path.line.length} points, ${path.bridges.length} bridges.`)
      laid.push({ id, name, surface, wide, through, ...path })
    }
    paths = laid
    // One path on a line.
    writeFileSync(new URL('src/data/json/atlas-paths.json', ROOT), `[\n${paths.map((path) => `  ${JSON.stringify(path)}`).join(',\n')}\n]\n`)
    // Every farm on a line too.
    const settlements = settle(paths.map(({ line }) => line), places.filter(({ kind }) => kind === 'city' || kind === 'village'), surveyOf(paths.flatMap(({ line }) => line)), KM_PER_DEGREE)
    console.log(`${settlements.length} farms, hamlets, fishers, mills and lodges.`)
    writeFileSync(new URL('src/data/json/atlas-settlements.json', ROOT), `[\n${settlements.map((settlement) => `  ${JSON.stringify(settlement)}`).join(',\n')}\n]\n`)
    process.exit()
  }

  const wanted = areas.filter(({ name }) => !only || name.toLowerCase() === only)
  if (!wanted.length) throw new Error(`There's no area called ${only}. There are: ${areas.map(({ name }) => name).join(', ')}.`)
  const closer: DetailArea[] = wanted.map((area) => ({ ...area, around: places.find(({ id }) => id === area.around), along: paths.find(({ id }) => id === area.along)?.line }))
  const settlements = readData('atlas-settlements') as Settlement[]
  if (!only) closer.push(...settledAreas(settlements))
  // On top of those that the whole globe has.
  const whole = only ? [] : detailTiles([{ level: LEVELS - 1 }], FLAT_LEVELS)
  // Whose land it is doesn't go as far down as the land itself.
  const details = noLand ? detailTiles([{ level: OVERLAY_LEVELS - 1 }], FLAT_LEVELS) : [...whole, ...detailTiles(closer, LEVELS)]
  const settled = places.filter(({ kind }) => kind === 'city' || kind === 'village')
  const everyPath: Path[] = [...paths, ...settlements.flatMap(({ track }): Path[] => (track ? [{ surface: 'track', line: track, bridges: [] }] : []))]
  const built: City[] = [...[...settled, ...settlements].map((place) => ({ ...place, roads: roadsIn(place, everyPath, KM_PER_DEGREE) })), ...paths.flatMap((path) => bridgesOf(path, KM_PER_DEGREE))]
  const cities = built.map((city) => drawCity(city, dryAround(city.lat, city.lon, city.size * 2.5), KM_PER_DEGREE))

  console.log(`Making the images… (${seconds()})`)
  for (const folder of ['tiles', 'cultures']) {
    if (!only && !noLand) rmSync(new URL(`${folder}/`, OUT), { recursive: true, force: true })
    for (let level = 0; level <= Math.max(LEVELS - 1, ...details.map((tile) => tile.level)); level++) mkdirSync(new URL(`${folder}/${level}/`, OUT), { recursive: true })
  }
  // The borders between regions are lines rather than part of the images: they stay thin up close.
  writeFileSync(new URL('borders.json', OUT), JSON.stringify(world.borders.map((line) => inDegrees(line, world.map, straightened))))
  // So are the lines of equal height. Each is its height in metres, where it starts, and then how much further every point
  // is than the last one: to the north and east, in hundredths of a degree. That keeps the file small.
  const { width, height } = world.map
  const heights = world.heightLines.map(([level, line]) => {
    const points = line.map(([x, y]) => [Math.round(9000 - (y / height) * 18000), Math.round((x / width) * 36000 - 18000)])
    return [level, ...points.flatMap(([lat, lon], n) => (n ? [lat - points[n - 1][0], lon - points[n - 1][1]] : [lat, lon]))]
  })
  writeFileSync(new URL('heights.json', OUT), JSON.stringify(heights))
  const work: Work[] = only ? [] : Array.from({ length: FACES }, (_, face) => ({ face }))
  for (let n = 0; n < details.length; n += 6) work.push({ tiles: details.slice(n, n + 6) })
  let bytes = 0
  // Some of the computer's processors at once, but not all.
  await Promise.all(
    Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { ...world, borders: [], heightLines: [], cities, sites, paths: everyPath, noLand } satisfies Shared })
      for (let next = work.shift(); next; next = work.shift()) {
        worker.postMessage(next)
        // Fails when the worker does.
        const [made] = (await once(worker, 'message')) as [number]
        bytes += made
      }
      await worker.terminate()
    }),
  )
  console.log(`${only ? 0 : FACES * ((4 ** FLAT_LEVELS - 1) / 3)} images from afar, and ${details.length} closer ones: ${(bytes / 1e6).toFixed(1)} MB. (${seconds()})`)
} else {
  const everything = workerData as Shared
  parentPort?.on('message', (work: Work) => parentPort?.postMessage('face' in work ? cutFace(work.face, everything) : paint(work.tiles, everything)))
}
