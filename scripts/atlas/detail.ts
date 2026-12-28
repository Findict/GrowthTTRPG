// Paints the closer images that some areas have (src/data/json/atlas-details.json), one pixel at a time.
//
// It starts from the same map as the whole globe, but goes on where that stops: the coast and the rivers get smaller and
// smaller bends, the hills smaller hills, and up close there are beaches and trees. All of it is the same bumps in the same
// places at every level, so nothing jumps when you zoom in. Cities are drawn over it (city.ts).
//
// The generator's map has about 2 km in a pixel. Everything here is in kilometres on that scale.

import { latLonToFace, tileToLatLon, wrapLon, type Tile } from '../../src/logic/atlas/healpix.ts'
import { clearedAt, paintCity, RAISE, RESHAPE, type CityDrawing, type CityPixels } from './city.ts'
import { ARCTIC_ROCK, bump, crags, bumpsAt, createPaint, GROUNDS, hex, highlandOf, highlandShare, mix, RIVER, ROCK, SHALLOW, WANDER, smooth, SNOW, type Color } from './paint.ts'
import { carved, metresOf } from './rivers.ts'
import { reliefAt, withHills, type Highland, type Relief } from './terrain.ts'

/** What the map says, for each of its pixels. */
export interface MapData {
  width: number
  height: number
  /** Kilometres in one of its pixels. */
  scale: number
  /**
   * FIELDS numbers for each pixel: height, the colour nature gives it (3), depth of the sea, temperature, how much is land,
   * how wooded it is (above 0: forest), how close to a river, and how high the ranges are that we added.
   */
  fields: Float32Array
  /** For each ground, and then for what's as nature has it: how much of it there is around each pixel. */
  shares: Float32Array[]
  /** The coasts, and the shores of the lakes: 4 numbers for each short line, from x, y to x, y. */
  coasts: Float32Array
  lakes: Float32Array
  /** The middle of each river: 8 numbers for each short line, x, y, half its width and the level of the water, twice. */
  rivers: Float32Array
  /** 6 numbers for each waterfall: x, y, half its width, which way it goes (to the east and to the south) and how many metres. */
  falls: Float32Array
  /** Whose land each pixel of the flat drawing is, or would be if there was land, and how many of those are in a pixel of the map. */
  owners: Uint8Array
  /** How much land there is around, from 0 to 1, in the flat drawing's pixels: for the north, where the Arctic Front's coast is. */
  inland: Float32Array
  /** Where the map has glaciers: 0 to 255, in the flat drawing's pixels. */
  ice: Uint8Array
  finer: number
}

/** A path, as [north, east] in degrees, and where it goes over water. */
export interface Path {
  /** A road of stone, one of dirt, or just a track to a farm. */
  surface: 'stone' | 'dirt' | 'track'
  /** Metres across, for a road that isn't as wide as most. */
  wide?: number
  line: [number, number][]
  bridges: [[number, number], [number, number]][]
}

export interface Site {
  id: string
  lat: number
  lon: number
}

export const FIELDS = 10

const SAND = hex('#e2d2a0')
const PASTURE = hex('#a3a566')
const FOAM = hex('#e4eff0')
const TRACK = hex('#c2a676')
const PLANKS = hex('#a08a68')
const STONES = hex('#b7b2a6')
/** The mountain around a city, like the cliffs in its drawing. */
const BARE = hex('#938c7b')
/** How many kilometres wide each is, and how clear from far away. In the order they're drawn. */
const SURFACES: { surface: Path['surface']; wide: number; clear: number; color: Color }[] = [
  { surface: 'track', wide: 0.0026, clear: 0.5, color: TRACK },
  { surface: 'dirt', wide: 0.0045, clear: 0.8, color: TRACK },
  { surface: 'stone', wide: 0.0075, clear: 1, color: STONES },
]

/** However far away it is, a road is still at least twice this many of an image's pixels wide. */
const LEAST = 0.62

/** How much of what a city adds to the land counts for the light: with all of it, one side would be white and the other black. */
const RAISED = 0.2

/** `sites`: where all cities are. Some change the water there. */
export function createDetail(map: MapData, cities: CityDrawing[], sites: Site[], paths: Path[] = []) {
  const reshapes = sites.flatMap((site) => (RESHAPE[site.id] ? [{ ...site, reshape: RESHAPE[site.id] }] : []))
  const raises = sites.flatMap((site) => (RAISE[site.id] ? [{ ...site, raise: RAISE[site.id] }] : []))
  const { width, height, scale, fields, shares } = map
  const { NORTH, painted, varied, seaAt, snowAt, arcticHeight, frozenAt, icySlope } = createPaint(width, height)
  /** The map's left and right edges are next to each other on the globe. */
  const wrapped = (x: number, wide = width) => ((x % wide) + wide) % wide
  /** Bumps around one place, worked out once where on the globe it is. `turned`: other bumps, for that many pixels further east. */
  function bumpsFrom(x: number, y: number) {
    const lat = Math.PI / 2 - (y / height) * Math.PI
    const across = Math.cos(lat)
    const pz = Math.sin(lat)
    const px = across * Math.cos((x / width) * 2 * Math.PI)
    const py = across * Math.sin((x / width) * 2 * Math.PI)
    const bumps = (octaves: number, frequency: number, turned = 0) => {
      if (!turned) return bumpsAt(px, py, pz, octaves, frequency)
      const angle = (turned / width) * 2 * Math.PI
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      return bumpsAt(px * c - py * s, py * c + px * s, pz, octaves, frequency)
    }
    /** The mountains there. */
    const relief = (h: number, range: number, highland: Highland | null, octaves: number) => reliefAt(px, py, pz, h, range, highland, octaves)
    return Object.assign(bumps, { relief })
  }
  type Bumps = ReturnType<typeof bumpsFrom>
  const RADIUS = (width * scale) / (2 * Math.PI)
  const KM_PER_DEGREE = (width * scale) / 360
  /** Kilometres in a pixel of the map, from north to south. */
  const DOWN = (KM_PER_DEGREE * 180) / height

  /** How many times bumps can get smaller before you can't see them any more, at this many kilometres in a pixel. */
  const enough = (frequency: number, pixel: number) => Math.max(1, Math.ceil(Math.log(RADIUS / (frequency * 1.6 * pixel)) / Math.log(2.03)))

  /** Something with a number for each of the map's pixels, in between those. */
  function between(numbers: Float32Array, x: number, y: number, each = 1, n = 0): number {
    const [fx, fy] = [wrapped(x), Math.min(height - 1.001, Math.max(0, y))]
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
    const [px, py] = [fx - ix, fy - iy]
    const [a, b] = [iy * width + (ix % width), iy * width + ((ix + 1) % width)]
    return (
      (numbers[a * each + n] * (1 - px) + numbers[b * each + n] * px) * (1 - py) +
      (numbers[(a + width) * each + n] * (1 - px) + numbers[(b + width) * each + n] * px) * py
    )
  }
  const field = (n: number, x: number, y: number) => between(fields, x, y, FIELDS, n)
  /** The same for the flat drawing's pixels. */
  function fine(numbers: Float32Array | Uint8Array, x: number, y: number): number {
    const row = width * map.finer
    const [fx, fy] = [wrapped(x) * map.finer, Math.min(numbers.length / row - 1.001, Math.max(0, y * map.finer))]
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
    const [px, py] = [fx - ix, fy - iy]
    const [a, b] = [iy * row + (ix % row), iy * row + ((ix + 1) % row)]
    return (numbers[a] * (1 - px) + numbers[b] * px) * (1 - py) + (numbers[a + row] * (1 - px) + numbers[b + row] * px) * py
  }
  /** The Arctic Front's own coast. As in the flat drawing, with smaller bays the closer you are. */
  const inlandAt = (x: number, y: number, bumps: Bumps, finer: number) => fine(map.inland, x, y) + (finer > 0 ? (bumps(5 + finer, 22) - bumps(5, 22)) * 0.24 : 0)
  /** Without corners at the pixels: those would show as facets in the hills. */
  function roundHeight(x: number, y: number): number {
    const [ix, iy] = [Math.round(x), Math.min(height - 2, Math.max(1, Math.round(y)))]
    const [tx, ty] = [x - ix, y - iy]
    const weights = (t: number) => [(0.5 - t) ** 2 / 2, 0.75 - t * t, (0.5 + t) ** 2 / 2]
    const [wx, wy] = [weights(tx), weights(ty)]
    let sum = 0
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) sum += fields[((iy + j - 1) * width + wrapped(ix + i - 1)) * FIELDS] * wx[i] * wy[j]
    return sum
  }

  // ---------- Water ----------

  /** The map's lines are smooth: places are moved around a little, by less and less, before looking where they are. */
  const BENDS = 230
  function bent(x: number, y: number, octaves: number, bumps: Bumps): [number, number] {
    // Large ones, and small ones on those: coves and capes.
    const [large, small] = [0.45, 0.2]
    return [
      x + bumps(octaves, BENDS) * large + bumps(octaves - 2, BENDS * 4.3, 350) * small,
      y + bumps(octaves, BENDS, 700) * large + bumps(octaves - 2, BENDS * 4.3, 1050) * small,
    ]
  }

  /** Further than this many kilometres from the water, it doesn't matter how far exactly. */
  const FAR = 3.5
  /** How far places are from the water, in kilometres, for places in one part of the map. Below 0: in it. */
  function shores(left: number, top: number, right: number, bottom: number) {
    const narrowest = Math.max(0.01, Math.min(...[top, bottom].map((y) => Math.cos(Math.PI / 2 - (y / height) * Math.PI))))
    const room = FAR / Math.min(scale * narrowest, DOWN) + 1
    // An area at one edge of the map goes on at the other.
    const turns = [-width, 0, width].filter((turn) => turn < 0 ? left - room < 0 : turn > 0 ? right + room > width : true)
    /** Where land goes on at the other edge, its outline has a side there that isn't a coast. */
    const isEdge = (ax: number, ay: number, bx: number, by: number) => (ax === bx && (ax <= 0 || ax >= width)) || (ay === by && (ay <= 0 || ay >= height))
    const near = (lines: Float32Array, each: number) => {
      const found: number[] = []
      for (const turn of turns) {
        for (let n = 0; n < lines.length; n += each) {
          const [ax, ay, bx, by] = [lines[n] + turn, lines[n + 1], lines[n + each / 2] + turn, lines[n + each / 2 + 1]]
          if (Math.max(ax, bx) < left - room || Math.min(ax, bx) > right + room || Math.max(ay, by) < top - room || Math.min(ay, by) > bottom + room) continue
          if (each === 4 && isEdge(lines[n], ay, lines[n + 2], by)) continue
          const at = found.push(...lines.subarray(n, n + each)) - each
          found[at] = ax
          found[at + each / 2] = bx
        }
      }
      return Float64Array.from(found)
    }
    /** For telling what's inside an outline: every line that's next to the area too, all the way to the right. */
    const beside = (lines: Float32Array) => {
      const found: number[] = []
      for (const turn of turns) for (let n = 0; n < lines.length; n += 4) {
        const [ax, ay, bx, by] = [lines[n] + turn, lines[n + 1], lines[n + 2] + turn, lines[n + 3]]
        if (Math.max(ay, by) >= top - 1 && Math.min(ay, by) <= bottom + 1 && Math.max(ax, bx) >= left - 1) found.push(ax, ay, bx, by)
      }
      return Float64Array.from(found)
    }
    /** How high the water is, in the river that was looked at last. */
    let level = 0
    /** Between two rivers, the land goes from the one's height to the other's over this many kilometres, not in one step. */
    const BLEND = 0.9
    const [banks, levels] = [new Float64Array(map.rivers.length / 4), new Float64Array(map.rivers.length / 4)]
    /** To the nearest line, or its edge when it has a width. */
    function away(lines: Float64Array, each: number, x: number, y: number, across: number): number {
      let least = FAR * FAR
      let nearest = FAR
      for (let n = 0; n < lines.length; n += each) {
        const h = each / 2
        const ax = (lines[n] - x) * across
        const ay = (lines[n + 1] - y) * DOWN
        const dx = (lines[n + h] - x) * across - ax
        const dy = (lines[n + h + 1] - y) * DOWN - ay
        const long = dx * dx + dy * dy
        const t = long ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / long)) : 0
        const px = ax + dx * t
        const py = ay + dy * t
        const square = px * px + py * py
        if (each === 4) {
          if (square < least) least = square
        } else {
          const bank = Math.sqrt(square) - (lines[n + 2] * (1 - t) + lines[n + 6] * t) * scale
          banks[n / 8] = bank
          levels[n / 8] = lines[n + 3] * (1 - t) + lines[n + 7] * t
          if (bank < nearest) nearest = bank
        }
      }
      if (each === 8 && nearest < FAR) {
        const reach = Math.min(BLEND, 0.02 + Math.max(0, nearest) * 0.6)
        let [sum, all] = [0, 0]
        for (let n = 0; n < lines.length / 8; n++) {
          const weight = Math.max(0, 1 - (banks[n] - nearest) / reach) ** 2
          sum += levels[n] * weight
          all += weight
        }
        level = sum / all
      }
      return each === 4 ? Math.sqrt(least) : nearest
    }
    function isInside(lines: Float64Array, x: number, y: number): boolean {
      let inside = false
      for (let n = 0; n < lines.length; n += 4) {
        const ay = lines[n + 1]
        const by = lines[n + 3]
        if (ay > y !== by > y && lines[n] + ((y - ay) / (by - ay)) * (lines[n + 2] - lines[n]) > x) inside = !inside
      }
      return inside
    }
    // Most lines are never the nearest one, so the area is cut into small parts that each have their own, for when they're needed.
    const PARTS = 48
    const [wide, high] = [(right - left) / PARTS + 1e-9, (bottom - top) / PARTS + 1e-9]
    const partOf = (x: number, y: number): [number, number] => [Math.floor((x - left) / wide), Math.floor((y - top) / high)]
    const nearest = (lines: Float64Array, each: number) => {
      const parts = new Map<number, Float64Array>()
      const room = Math.hypot(wide * scale, high * DOWN)
      return (x: number, y: number, across: number) => {
        const [i, j] = partOf(x, y)
        const key = (j + 1000) * 10000 + i + 1000
        let own = parts.get(key)
        if (!own) {
          const [mx, my] = [left + (i + 0.5) * wide, top + (j + 0.5) * high]
          const all = Array.from({ length: lines.length / each }, (_, n) => lines.subarray(n * each, (n + 1) * each))
          const far = all.map((line) => away(line, each, mx, my, across))
          const least = Math.min(...far)
          own = Float64Array.from(all.filter((_, n) => far[n] < FAR && far[n] <= least + room + (each === 8 ? BLEND : 0)).flatMap((line) => [...line]))
          parts.set(key, own)
        }
        return away(own, each, x, y, across)
      }
    }
    const inside = (lines: Float64Array) => {
      const rows = new Map<number, Float64Array>()
      return (x: number, y: number) => {
        const row = partOf(x, y)[1]
        let own = rows.get(row)
        if (!own) {
          const [from, to] = [top + row * high, top + (row + 1) * high]
          const found: number[] = []
          for (let n = 0; n < lines.length; n += 4) {
            if (Math.max(lines[n + 1], lines[n + 3]) >= from && Math.min(lines[n + 1], lines[n + 3]) <= to) found.push(...lines.subarray(n, n + 4))
          }
          own = Float64Array.from(found)
          rows.set(row, own)
        }
        return isInside(own, x, y)
      }
    }
    const [coast, shore, rivers] = [near(map.coasts, 4), near(map.lakes, 4), near(map.rivers, 8)]
    const [toCoast, toShore, toRiver] = [nearest(coast, 4), nearest(shore, 4), nearest(rivers, 8)]
    const [onLand, inLake] = [inside(beside(map.coasts)), inside(beside(map.lakes))]
    // Without a coast nearby it's all land, or all sea.
    const whole = coast.length ? null : onLand((left + right) / 2, (top + bottom) / 2)
    return (x: number, y: number, octaves: number, bumps: Bumps) => {
      // Open sea.
      if (whole === false && !rivers.length && !shore.length) return { sea: -FAR, fresh: FAR, bank: FAR, level: 0, bx: x, by: y }
      const [bx, by] = bent(x, y, octaves, bumps)
      if (whole !== null && !rivers.length && !shore.length) return { sea: whole ? FAR : -FAR, fresh: FAR, bank: FAR, level: 0, bx, by }
      const across = scale * Math.cos(Math.PI / 2 - (y / height) * Math.PI)
      const land = whole ?? onLand(bx, by)
      const sea = coast.length ? toCoast(bx, by, across) : FAR
      let fresh = rivers.length ? toRiver(bx, by, across) : FAR
      const bank = fresh
      const above = level
      if (shore.length) fresh = Math.min(fresh, toShore(bx, by, across) * (inLake(bx, by) ? -1 : 1))
      let signed = land ? sea : -sea
      for (const { lat, lon, reshape } of reshapes) {
        const [cx, cy] = onMap(lat, lon)
        const [east, south] = [(x - cx) * scale * Math.cos((lat * Math.PI) / 180), (y - cy) * DOWN]
        if (Math.abs(east) > FAR || Math.abs(south) > FAR) continue
        const [toSea, toFresh] = reshape(east * 1000, south * 1000, signed * 1000, fresh * 1000)
        signed = toSea / 1000
        fresh = toFresh / 1000
      }
      return { sea: signed, fresh, bank, level: above, bx, by }
    }
  }

  const onMap = (lat: number, lon: number): [number, number] => [((lon + 180) / 360) * width, ((90 - lat) / 180) * height]

  /** Where the map has something that's drawn at this place: the other way around from bent. For lines that follow a river. */
  function straightened(x: number, y: number): [number, number] {
    let [px, py] = [x, y]
    for (let n = 0; n < 40; n++) {
      const [bx, by] = bent(px, py, enough(BENDS, 0.05), bumpsFrom(px, py))
      px += (x - bx) * 0.6
      py += (y - by) * 0.6
    }
    return [px, py]
  }

  /** For drawing a city: how far places around it are from the water. */
  function dryAround(lat: number, lon: number, km: number) {
    const [x, y] = onMap(lat, lon)
    const reach = km / scale + 1
    const shore = shores(x - reach, y - reach, x + reach, y + reach)
    const octaves = enough(BENDS, 0.01)
    return (lat: number, lon: number) => {
      const [x, y] = onMap(lat, lon)
      const { sea, fresh } = shore(x, y, octaves, bumpsFrom(x, y))
      return Math.min(sea, fresh)
    }
  }

  /** For finding a way: how high places are (metres), and how far from the water (kilometres). Within these degrees. */
  function survey(south: number, north: number, west: number, east: number) {
    const shore = shores(...onMap(north, west), ...onMap(south, east))
    const [bends, hills, peaks] = [enough(BENDS, 0.01), enough(45, 0.1), enough(15, 0.1)]
    return (lat: number, lon: number) => {
      const [x, y] = onMap(lat, lon)
      const { sea, fresh, bank, level, bx, by } = shore(x, y, bends, bumpsFrom(x, y))
      const { up } = landAt(bx, by, bank, level, hills, peaks, raisedAt(x, y))
      return { high: metresOf(up), dry: Math.min(sea, fresh) }
    }
  }

  // ---------- Land ----------

  /** How many metres higher a city makes the land. */
  function raisedAt(x: number, y: number): number {
    let most = 0
    for (const { lat, lon, raise } of raises) {
      const [cx, cy] = onMap(lat, lon)
      const [east, south] = [(x - cx) * scale * Math.cos((lat * Math.PI) / 180), (y - cy) * DOWN]
      if (Math.abs(east) < 7 && Math.abs(south) < 7) most = Math.max(most, raise(east * 1000, south * 1000))
    }
    return most
  }

  /** How high the land is, at a place that has been bent already. `raised`: metres on top of that. */
  function landAt(bx: number, by: number, bank: number, level: number, hills: number, peaks: number, raised: number) {
    const bumps = bumpsFrom(bx, by)
    const h = roundHeight(bx, by) - 20
    // The ground is mixed as below, only for whether it's Highlands.
    const parts = h > 8 ? highlandAt(bx, by, bumps) : null
    const highland = parts ? highlandShare(parts) : 0
    const relief = bumps.relief(h, field(9, bx, by), parts && highland ? highlandOf(parts) : null, peaks)
    const before = withHills(h, field(9, bx, by), highland, bumps, hills) + relief.rise
    let up = bank < FAR ? carved(before, level, bank) : before
    if (raised) up = Math.sqrt(metresOf(up) + raised) - 2
    return { up, relief: { ...relief, rise: relief.rise + up - before }, bumps }
  }

  /** A place in a city's drawing: metres from its middle, to the east and to the south. */
  const inCity = ({ lat, lon }: { lat: number; lon: number }, at: { lat: number; lon: number }): [number, number] => [
    (at.lon - lon) * KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180) * 1000,
    (lat - at.lat) * KM_PER_DEGREE * 1000,
  ]
  /** The pixels of a city's drawing at a place: red, green, blue and how much of it there is. */
  function cityAt({ left, top, step, wide }: CityPixels, pixels: Float32Array, x: number, y: number): number[] | null {
    const [fx, fy] = [(x - left) / step - 0.5, (y - top) / step - 0.5]
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
    if (ix < 0 || iy < 0 || ix + 1 >= wide || (iy + 2) * wide * 4 > pixels.length) return null
    const [px, py] = [fx - ix, fy - iy]
    const i = (iy * wide + ix) * 4
    const [a, b, c, d] = [(1 - px) * (1 - py), px * (1 - py), (1 - px) * py, px * py]
    const at = (n: number) => pixels[i + n] * a + pixels[i + 4 + n] * b + pixels[i + wide * 4 + n] * c + pixels[i + wide * 4 + 4 + n] * d
    return at(3) ? [at(0), at(1), at(2), at(3)] : null
  }

  /** Always the same for the same tree: how far it is from the middle of its square, so they don't stand in rows. */
  const scattered = (i: number, j: number, n: number) => {
    const mixed = Math.sin(i * 12.9898 + j * 78.233 + n * 37.719) * 43758.5453
    return (mixed - Math.floor(mixed) - 0.5) * 0.95
  }

  /** The tops of trees, seen from above: how light each place is, from about −1 to 1. In metres. */
  function crowns(x: number, y: number): number {
    const SIZE = 9
    const [i, j] = [Math.floor(x / SIZE), Math.floor(y / SIZE)]
    let [nearest, light] = [Infinity, 0]
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const cx = (i + di + 0.5 + scattered(i + di, j + dj, 1)) * SIZE
        const cy = (j + dj + 0.5 + scattered(i + di, j + dj, 2)) * SIZE
        const away = Math.hypot(x - cx, y - cy)
        if (away >= nearest) continue
        nearest = away
        // Round, with the light from the northwest, and each a bit different.
        light = (cx - x + cy - y) * 0.09 - (away / SIZE) ** 2 * 0.9 + 0.12 + bump((i + di) * 7.7, (j + dj) * 4.9, 2.5) * 0.25
      }
    }
    return light
  }

  /** Not a straight line from one ground to the next. */
  const wander = (x: number, y: number, bumps: Bumps): [number, number] => [x + bumps(5, 20) * WANDER, y + bumps(5, 20, 300) * WANDER]
  function highlandAt(x: number, y: number, bumps: Bumps): number[] | null {
    const at = wander(x, y, bumps)
    const parts = shares.map((share) => between(share, ...at))
    const all = parts.reduce((sum, part) => sum + part, 0)
    return all > 1e-4 ? parts.map((part) => part / all) : null
  }

  /** The Arctic Front, and the sea along it: rows of the map that are too close to the pole for its own outlines. */
  function arctic(x: number, y: number, bumps: Bumps, inland: number, [east, south]: number[], finer: number): Color {
    const temperature = field(5, x, y)
    const land = smooth(0.42, 0.44, inland)
    let color: Color = [0, 0, 0]
    if (land < 1) color = mix(seaAt(x, y, field(4, x, y), smooth(0.2, 0.42, inland) * 0.5, temperature), SNOW, frozenAt(x, y, temperature, smooth(0, 0.3, inland)))
    if (land > 0) {
      const icy = GROUNDS.map((kind) => Number(kind === 'ice'))
      let soil = painted([0, 0, 0], [...icy, 0], x, y, 0, 0, 0.2, 0.75).color
      // As high as it is over half a pixel of the map: what the flat drawing has.
      const [riseEast, riseSouth] = [east * 0.5, south * 0.5]
      // Smaller bumps make all of it steeper, but not barer.
      soil = mix(soil, ARCTIC_ROCK, smooth(1.3, 2.7, Math.hypot(riseEast, riseSouth) / (1 + finer * 0.35) + bumps(4, 60) * 1.5) * 0.9)
      const light = 1 + Math.max(-0.42, Math.min(0.08, icySlope(x, riseEast, riseSouth)))
      color = mix(color, soil.map((part) => Math.min(255, part * light)) as Color, land)
      if (land < 1) color = mix(color, [60, 70, 66], 0.35)
    }
    return color
  }

  /** How many kilometres each pixel of an image is from these paths, and from where one goes over water. Only close to them. Null: there are none. */
  function trackIn(paths: Path[], broad: number, tile: Tile, size: number, pixel: number) {
    const wide = size + 2
    const [near, over] = [new Float32Array(wide * wide).fill(Infinity), new Float32Array(wide * wide).fill(Infinity)]
    const across = 2 ** tile.level
    let any = false
    const reach = Math.ceil((Math.max(broad / 2, pixel * LEAST * 1.4) * 2.2) / pixel) + 1
    /** Where a place is in the image, in pixels. */
    const inImage = ([lat, lon]: [number, number]): [number, number] | null => {
      const { face, u, v } = latLonToFace({ lat, lon })
      return face === tile.face ? [(u * across - tile.x) * (size - 1) + 1, (1 - (v * across - tile.y)) * (size - 1) + 1] : null
    }
    const draw = (to: Float32Array, a: [number, number], b: [number, number]) => {
      const [from, until] = [inImage(a), inImage(b)]
      if (!from || !until) return
      const [ax, ay, dx, dy] = [...from, until[0] - from[0], until[1] - from[1]]
      const [x0, x1] = [Math.max(0, Math.floor(Math.min(ax, ax + dx) - reach)), Math.min(wide - 1, Math.ceil(Math.max(ax, ax + dx) + reach))]
      const [y0, y1] = [Math.max(0, Math.floor(Math.min(ay, ay + dy) - reach)), Math.min(wide - 1, Math.ceil(Math.max(ay, ay + dy) + reach))]
      const long = dx * dx + dy * dy
      if (x0 <= x1 && y0 <= y1) any = true
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const t = long ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / long)) : 0
          const far = Math.hypot(ax + dx * t - x, ay + dy * t - y)
          if (far <= reach) to[y * wide + x] = Math.min(to[y * wide + x], far * pixel)
        }
      }
    }
    for (const { line, bridges } of paths) {
      for (let n = 1; n < line.length; n++) draw(near, line[n - 1], line[n])
      for (const [from, to] of bridges) draw(over, from, to)
    }
    return any ? { near, over } : null
  }

  /** One image: the land, and whose land each pixel is (0: nobody's). `size`: pixels along its side. */
  function paintTile(tile: Tile, size: number): { pixels: Uint8Array; owners: Uint8Array } {
    // One more pixel on every side, for the slopes at the edge.
    const wide = size + 2
    const [mapX, mapY, rise] = [new Float64Array(wide * wide), new Float64Array(wide * wide), new Float64Array(wide * wide)]
    const middle = tileToLatLon(tile, 0.5, 0.5)
    const [middleX] = onMap(middle.lat, middle.lon)
    const places: { lat: number; lon: number }[] = []
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    for (let py = 0; py < wide; py++) {
      for (let px = 0; px < wide; px++) {
        // The first and last pixel are on the tile's edge, and the same as its neighbour's: no seams. The top of the image
        // is v = 1.
        const place = tileToLatLon(tile, (px - 1) / (size - 1), 1 - (py - 1) / (size - 1))
        const [there, y] = onMap(place.lat, place.lon)
        // Next to the rest of the tile, also over the map's edge.
        const x = there + Math.round((middleX - there) / width) * width
        const i = py * wide + px
        places.push(place)
        mapX[i] = x
        mapY[i] = y
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
    /** Kilometres in a pixel of the image. */
    const pixel = ((Math.sqrt((4 * Math.PI) / 12) / 2 ** tile.level) * RADIUS) / (size - 1)
    const shore = shores(left, top, right, bottom)
    const [hills, patches, bends, peaks] = [enough(45, pixel), enough(40, pixel), enough(BENDS, pixel), enough(15, pixel)]
    // Up close, forests have a sharper edge, and trees.
    const soft = Math.max(0.008, 0.2 * Math.min(1, pixel / 0.32) ** 0.8)
    const [closeBy, groves, trees] = [smooth(0.25, 0.02, pixel), smooth(0.07, 0.03, pixel), smooth(0.018, 0.008, pixel)]
    // Where the coast is, and how high the land.
    const reliefs: (Relief | undefined)[] = new Array(wide * wide)
    const [seas, freshes, bentX, bentY] = Array.from({ length: 4 }, () => new Float64Array(wide * wide))
    /** How white the water is: from 0 to 1. */
    const foam = new Float32Array(wide * wide)
    const raised = new Float32Array(wide * wide)
    const [inland, finer] = [new Float32Array(wide * wide), Math.min(6, Math.max(0, Math.round(Math.log2(0.52 / pixel))))]
    const tracks = SURFACES.flatMap((kind) => {
      const alike = paths.filter(({ surface }) => surface === kind.surface)
      // The widest ones last, over the others.
      const widths = [...new Set(alike.map(({ wide }) => (wide ? wide / 1000 : kind.wide)))].sort((a, b) => a - b)
      return widths.flatMap((wide) => {
        const track = trackIn(alike.filter((path) => (path.wide ? path.wide / 1000 : kind.wide) === wide), wide, tile, size, pixel)
        return track ? [{ ...kind, wide, least: LEAST * Math.min(1.4, Math.max(1, wide / kind.wide)), ...track }] : []
      })
    })
    const falls = Array.from({ length: map.falls.length / 6 }, (_, n) => map.falls.subarray(n * 6, n * 6 + 6)).filter(([x, y]) => x > left - 2 && x < right + 2 && y > top - 2 && y < bottom + 2)
    for (let i = 0; i < rise.length; i++) {
      if (mapY[i] < NORTH) {
        inland[i] = inlandAt(mapX[i], mapY[i], bumpsFrom(mapX[i], mapY[i]), finer)
        rise[i] = arcticHeight(mapX[i], mapY[i], inland[i], finer)
        continue
      }
      const { sea, fresh, bank, level, bx, by } = shore(mapX[i], mapY[i], bends, bumpsFrom(mapX[i], mapY[i]))
      seas[i] = sea
      freshes[i] = fresh
      bentX[i] = bx
      bentY[i] = by
      // Not at sea, where nobody sees it.
      if (sea < -4 * pixel) continue
      raised[i] = raisedAt(mapX[i], mapY[i])
      // The land has the same bends as its rivers: those are in the valleys.
      const { up, relief, bumps } = landAt(bx, by, bank, level, hills, peaks, raised[i] * RAISED)
      rise[i] = up
      reliefs[i] = relief
      for (const [x, y, half, east, south, drop] of falls) {
        const [dx, dy] = [(bx - x) * scale * Math.cos(Math.PI / 2 - (y / height) * Math.PI), (by - y) * DOWN]
        const [down, side] = [dx * east + dy * south, dx * -south + dy * east]
        const [far, broad] = [drop / 1000, half * scale]
        if (Math.abs(down) > 1.5 || Math.abs(side) > 1) continue
        // The pool under it, that the water wore out.
        const pool = broad * 1.12 + 0.012 + far * 0.1
        freshes[i] = Math.min(freshes[i], Math.hypot(down - pool * 0.9, side) - pool)
        // The edge bends upstream in the middle, where most of the water is. Rocks part it here and there.
        const edge = down + broad * 0.5 * Math.max(0, 1 - (side / broad) ** 2) + bumps(3, 14000) * Math.min(0.05, broad * 0.4)
        const rocks = smooth(-0.34, -0.2, bumps(3, RADIUS / Math.max(0.05, broad * 0.8))) * smooth(0.03, 0.01, pixel) + smooth(0.01, 0.03, pixel)
        const fallen = far * 0.55 + 0.012
        const over = smooth(-0.004 - pixel * 0.6, 0.002, edge) * smooth(fallen + pixel, fallen * 0.8 + pixel * 0.3, edge) * smooth(broad + pixel * 0.6, broad * 0.92, Math.abs(side)) * rocks
        // White water under it, less and less further on, in streaks.
        const streaks = bumps(3, 26000) * 0.9 + bumps(2, 70000) * 0.5
        const churned = smooth(0, fallen, edge) * Math.exp(-Math.max(0, edge - fallen) / (far * 1.2 + 0.05)) * (0.6 + streaks)
        foam[i] = Math.max(foam[i], over * (0.95 + bumps(2, 60000) * 0.25), churned * smooth(pixel * 0.5, -pixel * 0.5, freshes[i]))
      }
    }
    // The cities in it, a bit sharper than the image itself.
    const there = cities.flatMap((city) => {
      const east = wrapLon(middle.lon - city.lon) * Math.cos((city.lat * Math.PI) / 180)
      if (Math.hypot(middle.lat - city.lat, east) * KM_PER_DEGREE > (city.half / 1000) * 1.5 + pixel * size * 1.1) return []
      // A farm isn't more than a speck from far away.
      if (city.half < pixel * 4000) return []
      const [cx, cy] = onMap(city.lat, city.lon)
      const metres = [scale * 1000 * Math.cos((city.lat * Math.PI) / 180), DOWN * 1000]
      const box = { left: (left - cx) * metres[0], top: (top - cy) * metres[1], right: (right - cx) * metres[0], bottom: (bottom - cy) * metres[1] }
      const drawn = paintCity(city, box, pixel * 700)
      // How far it goes, in the map's pixels: most of an image isn't near most of its farms.
      const [wideX, highY] = metres.map((metre) => (city.half * 1.1 + pixel * 1000) / metre)
      const isNear = (x: number, y: number) => Math.abs(x - cx) < wideX && Math.abs(y - cy) < highY
      return drawn ? [{ city, drawn, isNear }] : []
    })

    const pixels = new Uint8Array(size * size * 3)
    const owners = new Uint8Array(size * size)
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const i = (py + 1) * wide + px + 1
        const [x, y] = [mapX[i], mapY[i]]
        const [sea, fresh, bx, by] = [seas[i], freshes[i], bentX[i], bentY[i]]
        const bumps = bumpsFrom(x, y)
        /** How steep it is to the east and to the south, from how much higher the pixels around it are. */
        const slopes = () => {
          const [ax, ay] = [mapX[i + 1] - mapX[i - 1], mapY[i + 1] - mapY[i - 1]]
          const [cx, cy] = [mapX[i + wide] - mapX[i - wide], mapY[i + wide] - mapY[i - wide]]
          const [da, dc] = [rise[i + 1] - rise[i - 1], rise[i + wide] - rise[i - wide]]
          const turned = ax * cy - cx * ay
          const found = [(da * cy - dc * ay) / turned / Math.cos((places[i].lat * Math.PI) / 180), (dc * ax - da * cx) / turned]
          // On the pole itself there's no east.
          return found.every((slope) => Math.abs(slope) < 1e4) ? found : [0, 0]
        }
        if (y < NORTH) {
          pixels.set(arctic(x, y, bumps, inland[i], slopes(), finer).map((part) => Math.max(0, Math.min(255, Math.round(part)))), (py * size + px) * 3)
          continue
        }
        const land = Math.min(1, Math.max(0, 0.5 + sea / pixel))
        let color: Color = [0, 0, 0]
        // A river and the sea run into each other over a kilometre or two. The river itself has no beach or surf there.
        // Rivers on the map can go on under the sea: that part doesn't show.
        const salt = Math.max(smooth(0, 0.7, fresh), smooth(0, -0.9, sea))
        if (sea < 1) {
          color = seaAt(x, y, field(4, x, y), field(6, x, y), field(5, x, y))
          color = mix(color, SNOW, frozenAt(x, y, field(5, x, y), 0))
          // Clearer over the shallows right at the coast.
          color = mix(color, SHALLOW, salt * closeBy * 0.75 * smooth(-0.45 - bumps(6, 900) * 0.5, 0, sea))
          color = mix(color, RIVER, (1 - salt) * 0.92)
          color = mix(color, FOAM, salt * groves * 0.55 * smooth(-0.03, -0.004, sea + bumps(3, 30000) * 0.02))
        }
        if (land > 0) {
          let soil: Color = [field(1, x, y), field(2, x, y), field(3, x, y)]
          const [gx, gy] = wander(x, y, bumps)
          const parts = shares.map((share) => between(share, gx, gy))
          const all = parts.reduce((sum, part) => sum + part, 0)
          let wood = 0
          let highland = 0
          const cleared = there.reduce((most, { city, isNear }) => (isNear(x, y) ? Math.max(most, clearedAt(city, ...inCity(city, places[i]))) : most), 0)
          if (all > 1e-4) {
            highland = highlandShare(parts) / all
            // Close by, forests have ragged edges, and clearings.
            // Looked up a bit to the side, by more in one place than in the next: otherwise their edges have straight parts.
            const [wx, wy] = [x + closeBy * bumps(4, 130, 900) * 3.4, y + closeBy * bumps(4, 130, 1300) * 3.4]
            let here = field(7, wx, wy) + bumpsFrom(wx, wy)(patches, 40) * 0.3 + closeBy * (bumps(patches - 3, 260, 500) * 0.2 + bumps(patches - 5, 1300, 900) * 0.08)
            // It thins out first: groups of trees stand on their own in the grass, and there's grass in between the last ones.
            here += closeBy * bumps(4, 170, 1700) * 0.26 * smooth(0.32, 0.08, Math.abs(here))
            const thin = closeBy * smooth(-0.17, -0.02, here) * smooth(0.15, 0.01, here)
            if (thin) here += thin * (bumps(patches - 5, 1150, 1500) * 0.3 + bumps(patches - 7, 4300, 1900) * 0.24)
            const grove = groves ? bumps(2, RADIUS / 0.11) * soft * 2.4 * groves : 0
            const grown = painted(soil, parts.map((part) => part / all), x, y, here + grove, field(8, x, y), soft + thin * 0.05, 0.75 + 0.25 * closeBy, reliefs[i])
            soil = varied(grown.color, x, y)
            wood = grown.wood
            soil = mix(soil, PASTURE, cleared * 0.92)
            wood *= 1 - cleared
            // Bare rock on the mountain around a city.
            const bare = raised[i] ? smooth(90, 300, raised[i] + bumps(4, RADIUS / 0.5) * 260) * 0.7 : 0
            soil = mix(soil, BARE, bare)
            wood *= 1 - bare
          }
          // Grass isn't the same everywhere, and neither are treetops.
          let light = 1 + bumps(3, 2600) * 0.16 * closeBy * (1 - wood)
          if (groves) light += wood * groves * (bumps(2, RADIUS / 0.07) * 0.42 - 0.03)
          if (pixel < 0.004) {
            // The same width for a whole degree: otherwise trees far to the east would be slanted.
            const [east, south] = [x * scale * 1000 * Math.cos((Math.round(places[i].lat) * Math.PI) / 180), y * DOWN * 1000]
            if (wood > 0.02) light += wood * smooth(0.004, 0.0018, pixel) * crowns(east, south)
            light += (1 - wood) * smooth(0.004, 0.0018, pixel) * bump(east / 5, south / 5, 1.5) * 0.045
          }
          if (trees) light += wood * trees * bumps(1, RADIUS / 0.022) * 0.5
          // Whole hills are a bit lighter or darker, drier or greener.
          light += bumps(4, 420, 200) * 0.13 * closeBy
          const dry = bumps(4, 300, 1200) * 0.12 * closeBy
          soil = [soil[0] * (1 + dry), soil[1] * (1 + dry * 0.35), soil[2] * (1 - dry * 0.3)]
          const h = field(0, x, y)
          soil = mix(soil, ROCK, Math.max(smooth(34, 56, h + rise[i] * 0.12) * 0.85, crags(field(9, x, y), (reliefs[i]?.rise ?? 0) + bumps(4, 260) * 1.6)) * (1 - highland))
          soil = mix(soil, SNOW, snowAt(x, y, rise[i], field(5, x, y)) * (1 - highland) * 0.92)
          const icy = parts[GROUNDS.indexOf('ice')] / Math.max(all, 1e-4)
          soil = mix(soil, SNOW, Math.max(fine(map.ice, x, y) / 255, smooth(-6, -9, field(5, x, y))) * 0.92 * (1 - icy))

          // The light comes from the northwest.
          const [east, south] = slopes()
          light += Math.max(-0.42, Math.min(0.3, (east + south) * 0.5 * 0.16 * (1 - cleared * 0.65)))

          // Beaches, wide in one place and gone in the next.
          const beach = 0.07 + bumps(3, 1100) * 0.16
          if (closeBy && sea < beach) soil = mix(soil, SAND, closeBy * smooth(beach, beach * 0.6, sea))
          soil = soil.map((part) => Math.min(255, part * light)) as Color
          for (const { surface, wide: broad, least, clear, color, near: away } of tracks) {
            const near = away[i]
            if (near === Infinity) continue
            const isStone = surface === 'stone'
            // Never thinner than what you can see. Dirt is worn into the ground, wider in one place than in the next.
            const half = Math.max(broad / 2, pixel * least) + (isStone ? 0 : bumps(2, 60000) * 0.0012)
            const strong = 0.9 * clear * Math.min(1, (0.03 / pixel) ** 0.45)
            soil = mix(soil, soil.map((part) => part * (isStone ? 0.7 : 0.82)) as Color, smooth(half * 2.1, half, near) * strong * 0.6)
            let ground = color
            let worn = 1
            if (pixel < 0.003) {
              const [east, south] = [x * scale * 1000 * Math.cos((Math.round(places[i].lat) * Math.PI) / 180), y * DOWN * 1000]
              if (isStone) {
                // Stones, with a row of darker ones along both edges and ruts from the carts.
                const stones = bump(east / 1.7, south / 1.7, 3.5) * 0.13 + bump(east / 6, south / 6, 8.5) * 0.07
                const edge = smooth(half - 0.0012, half - 0.0006, near) * 0.22
                ground = color.map((part) => part * (1 + stones - edge - smooth(0.0008, 0.0003, Math.abs(near - broad * 0.17)) * 0.07)) as Color
              } else {
                // Ruts, and a bit of grass in between.
                worn = 1 - 0.35 * smooth(0.0007, 0.0002, near) - 0.2 * smooth(0.0018, 0.0026, near)
              }
            }
            if (!isStone) ground = ground.map((part) => part * (1 + bumps(2, 90000) * 0.12)) as Color
            soil = mix(soil, ground, smooth(half + pixel * 0.5, half - pixel * 0.5, near) * strong * worn)
          }
          const wet = Math.min(1, Math.max(0, 0.5 - fresh / pixel))
          if (wet) {
            const river = sea < 1 ? mix(color, RIVER, smooth(0, 1, sea)) : RIVER
            soil = mix(soil, river, wet)
          }
          // Close by, bridges have a drawing of their own.
          if (wet && pixel > 0.004) for (const { surface, over } of tracks) soil = mix(soil, surface === 'stone' ? STONES : PLANKS, smooth(pixel * 1.1, pixel * 0.3, over[i]) * 0.9)
          if (foam[i]) soil = mix(soil, FOAM, Math.min(0.95, Math.max(0, foam[i])))
          color = mix(color, soil, land)
          // A thin shore, for as long as there's no beach to see.
          if (land < 1) color = mix(color, [60, 70, 66], 0.35 * (1 - groves) * (1 - smooth(1.5 * pixel, 0, fresh)))
        }
        // Water isn't the same everywhere either.
        if (sea < 0 || fresh < 0) color = color.map((part) => part * (1 + bumps(4, 1400) * 0.05 * closeBy)) as Color
        for (const { city, drawn, isNear } of there) {
          if (!isNear(x, y)) continue
          const [cx, cy] = inCity(city, places[i])
          const over = (pixels: Float32Array, part: number) => {
            const found = part && cityAt(drawn, pixels, cx, cy)
            if (found) color = color.map((have, n) => have * (1 - found[3] * part) + found[n] * part) as Color
          }
          // What's flat on the ground stops at the water. Piers don't.
          over(drawn.ground, smooth(0, 0.01, Math.min(sea, fresh)))
          over(drawn.upright, 1)
        }
        const at = py * size + px
        for (let n = 0; n < 3; n++) pixels[at * 3 + n] = Math.max(0, Math.min(255, Math.round(color[n])))
        if (land > 0.5 && fresh > 0) {
          const row = width * map.finer
          owners[at] = map.owners[Math.floor(by * map.finer) * row + Math.floor(wrapped(bx * map.finer, row))]
        }
      }
    }
    return { pixels, owners }
  }

  return { paintTile, dryAround, survey, straightened, KM_PER_DEGREE }
}
