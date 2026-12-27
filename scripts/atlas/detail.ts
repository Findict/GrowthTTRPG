// Paints the closer images that some areas have (src/data/json/atlas-details.json), one pixel at a time.
//
// It starts from the same map as the whole globe, but goes on where that stops: the coast and the rivers get smaller and
// smaller bends, the hills smaller hills, and up close there are beaches and trees. All of it is the same bumps in the same
// places at every level, so nothing jumps when you zoom in. Cities are drawn over it (city.ts).
//
// The generator's map has about 2 km in a pixel. Everything here is in kilometres on that scale.

import { tileToLatLon, type Tile } from '../../src/logic/atlas/healpix.ts'
import { clearedAt, paintCity, RESHAPE, type CityDrawing, type CityPixels } from './city.ts'
import { bump, crags, bumpsAt, createPaint, hex, highlandOf, highlandShare, mix, RIVER, ROCK, SHALLOW, WANDER, smooth, SNOW, type Color } from './paint.ts'
import { carved } from './rivers.ts'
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
  finer: number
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

/** `sites`: where all cities are. Some change the coast there. */
export function createDetail(map: MapData, cities: CityDrawing[], sites: Site[]) {
  const reshapes = sites.flatMap((site) => (RESHAPE[site.id] ? [{ ...site, reshape: RESHAPE[site.id] }] : []))
  const { width, height, scale, fields, shares } = map
  const { painted, varied, seaAt, snowAt } = createPaint(width, height)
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
    const [fx, fy] = [Math.max(0, x), Math.min(height - 1.001, Math.max(0, y))]
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
    const [px, py] = [fx - ix, fy - iy]
    const [a, b] = [iy * width + (ix % width), iy * width + ((ix + 1) % width)]
    return (
      (numbers[a * each + n] * (1 - px) + numbers[b * each + n] * px) * (1 - py) +
      (numbers[(a + width) * each + n] * (1 - px) + numbers[(b + width) * each + n] * px) * py
    )
  }
  const field = (n: number, x: number, y: number) => between(fields, x, y, FIELDS, n)
  /** Without corners at the pixels: those would show as facets in the hills. */
  function roundHeight(x: number, y: number): number {
    const [ix, iy] = [Math.round(x), Math.min(height - 2, Math.max(1, Math.round(y)))]
    const [tx, ty] = [x - ix, y - iy]
    const weights = (t: number) => [(0.5 - t) ** 2 / 2, 0.75 - t * t, (0.5 + t) ** 2 / 2]
    const [wx, wy] = [weights(tx), weights(ty)]
    let sum = 0
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) sum += fields[((iy + j - 1) * width + ((ix + i - 1 + width) % width)) * FIELDS] * wx[i] * wy[j]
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
    const room = FAR / Math.min(scale * Math.cos(Math.PI / 2 - (top / height) * Math.PI), DOWN) + 1
    const near = (lines: Float32Array, each: number) => {
      const found: number[] = []
      for (let n = 0; n < lines.length; n += each) {
        const [ax, ay, bx, by] = [lines[n], lines[n + 1], lines[n + each / 2], lines[n + each / 2 + 1]]
        if (Math.max(ax, bx) < left - room || Math.min(ax, bx) > right + room || Math.max(ay, by) < top - room || Math.min(ay, by) > bottom + room) continue
        found.push(...lines.subarray(n, n + each))
      }
      return Float64Array.from(found)
    }
    /** For telling what's inside an outline: every line that's next to the area too, all the way to the right. */
    const beside = (lines: Float32Array) => {
      const found: number[] = []
      for (let n = 0; n < lines.length; n += 4) {
        const [ax, ay, bx, by] = lines.subarray(n, n + 4)
        if (Math.max(ay, by) >= top - 1 && Math.min(ay, by) <= bottom + 1 && Math.max(ax, bx) >= left - 1) found.push(ax, ay, bx, by)
      }
      return Float64Array.from(found)
    }
    /** How high the water is, in the river that was looked at last. */
    let level = 0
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
          if (bank >= nearest) continue
          nearest = bank
          level = lines[n + 3] * (1 - t) + lines[n + 7] * t
        }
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
          own = Float64Array.from(all.filter((_, n) => far[n] < FAR && far[n] <= least + room).flatMap((line) => [...line]))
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

  // ---------- Land ----------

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

  /** The tops of trees, seen from above: how light each place is, from about −1 to 1. In metres. */
  function crowns(x: number, y: number): number {
    const SIZE = 9
    const [i, j] = [Math.floor(x / SIZE), Math.floor(y / SIZE)]
    let [nearest, light] = [Infinity, 0]
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const cx = (i + di + 0.5 + bump((i + di) * 5.3, (j + dj) * 3.1, 4.5) * 0.45) * SIZE
        const cy = (j + dj + 0.5 + bump((i + di) * 2.7, (j + dj) * 6.7, 8.5) * 0.45) * SIZE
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

  /** One image: the land, and whose land each pixel is (0: nobody's). `size`: pixels along its side. */
  function paintTile(tile: Tile, size: number): { pixels: Uint8Array; owners: Uint8Array } {
    // One more pixel on every side, for the slopes at the edge.
    const wide = size + 2
    const [mapX, mapY, rise] = [new Float64Array(wide * wide), new Float64Array(wide * wide), new Float64Array(wide * wide)]
    const middle = tileToLatLon(tile, 0.5, 0.5)
    const places: { lat: number; lon: number }[] = []
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    for (let py = 0; py < wide; py++) {
      for (let px = 0; px < wide; px++) {
        // The first and last pixel are on the tile's edge, and the same as its neighbour's: no seams. The top of the image
        // is v = 1.
        const place = tileToLatLon(tile, (px - 1) / (size - 1), 1 - (py - 1) / (size - 1))
        const [x, y] = onMap(place.lat, place.lon)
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
    const falls = Array.from({ length: map.falls.length / 6 }, (_, n) => map.falls.subarray(n * 6, n * 6 + 6)).filter(([x, y]) => x > left - 2 && x < right + 2 && y > top - 2 && y < bottom + 2)
    for (let i = 0; i < rise.length; i++) {
      const { sea, fresh, bank, level, bx, by } = shore(mapX[i], mapY[i], bends, bumpsFrom(mapX[i], mapY[i]))
      seas[i] = sea
      freshes[i] = fresh
      bentX[i] = bx
      bentY[i] = by
      // Not at sea, where nobody sees it.
      if (sea < -4 * pixel) continue
      // The land has the same bends as its rivers: those are in the valleys.
      const bumps = bumpsFrom(bx, by)
      const h = roundHeight(bx, by) - 20
      // The ground is mixed as below, only for whether it's Highlands.
      const parts = h > 8 ? highlandAt(bx, by, bumps) : null
      const highland = parts ? highlandShare(parts) : 0
      const relief = bumps.relief(h, field(9, bx, by), parts && highland ? highlandOf(parts) : null, peaks)
      const up = withHills(h, field(9, bx, by), highland, bumps, hills) + relief.rise
      rise[i] = bank < FAR ? carved(up, level, bank) : up
      reliefs[i] = { ...relief, rise: relief.rise + rise[i] - up }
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
      if (Math.hypot(middle.lat - city.lat, middle.lon - city.lon) * KM_PER_DEGREE > (city.half / 1000) * 1.5 + pixel * size) return []
      const spots = places.map((place) => inCity(city, place))
      const [xs, ys] = [spots.map(([x]) => x), spots.map(([, y]) => y)]
      const least = (all: number[]) => all.reduce((a, b) => Math.min(a, b))
      const most = (all: number[]) => all.reduce((a, b) => Math.max(a, b))
      const drawn = paintCity(city, { left: least(xs), top: least(ys), right: most(xs), bottom: most(ys) }, pixel * 700)
      return drawn ? [{ city, drawn }] : []
    })

    const pixels = new Uint8Array(size * size * 3)
    const owners = new Uint8Array(size * size)
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const i = (py + 1) * wide + px + 1
        const [x, y] = [mapX[i], mapY[i]]
        const [sea, fresh, bx, by] = [seas[i], freshes[i], bentX[i], bentY[i]]
        const bumps = bumpsFrom(x, y)
        const land = Math.min(1, Math.max(0, 0.5 + sea / pixel))
        let color: Color = [0, 0, 0]
        // A river and the sea run into each other over a kilometre or two. The river itself has no beach or surf there.
        // Rivers on the map can go on under the sea: that part doesn't show.
        const salt = Math.max(smooth(0, 0.7, fresh), smooth(0, -0.9, sea))
        if (sea < 1) {
          color = seaAt(x, y, field(4, x, y), field(6, x, y), field(5, x, y))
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
          const cleared = there.reduce((most, { city }) => Math.max(most, clearedAt(city, ...inCity(city, places[i]))), 0)
          if (all > 1e-4) {
            highland = highlandShare(parts) / all
            // Close by, forests have ragged edges, and clearings.
            const here = field(7, x, y) + bumps(patches, 40) * 0.3 + closeBy * (bumps(patches - 3, 260, 500) * 0.2 + bumps(patches - 5, 1300, 900) * 0.08)
            const grove = groves ? bumps(2, RADIUS / 0.11) * soft * 2.4 * groves : 0
            const grown = painted(soil, parts.map((part) => part / all), x, y, here + grove, field(8, x, y), soft, 0.75 + 0.25 * closeBy, reliefs[i])
            soil = varied(grown.color, x, y)
            wood = grown.wood
            soil = mix(soil, PASTURE, cleared * 0.92)
            wood *= 1 - cleared
          }
          // Grass isn't the same everywhere, and neither are treetops.
          let light = 1 + bumps(3, 2600) * 0.16 * closeBy * (1 - wood)
          if (groves) light += wood * groves * (bumps(2, RADIUS / 0.07) * 0.42 - 0.03)
          if (pixel < 0.004) {
            const [east, south] = [x * scale * 1000 * Math.cos((places[i].lat * Math.PI) / 180), y * DOWN * 1000]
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
          soil = mix(soil, SNOW, smooth(-6, -9, field(5, x, y)) * 0.92)

          // How steep it is to the east and to the south, from how much higher the pixels around it are. The light comes from
          // the northwest.
          const [ax, ay] = [mapX[i + 1] - mapX[i - 1], mapY[i + 1] - mapY[i - 1]]
          const [cx, cy] = [mapX[i + wide] - mapX[i - wide], mapY[i + wide] - mapY[i - wide]]
          const [da, dc] = [rise[i + 1] - rise[i - 1], rise[i + wide] - rise[i - wide]]
          const turned = ax * cy - cx * ay
          const [east, south] = [(da * cy - dc * ay) / turned / Math.cos((places[i].lat * Math.PI) / 180), (dc * ax - da * cx) / turned]
          light += Math.max(-0.42, Math.min(0.3, (east + south) * 0.5 * 0.16))

          // Beaches, wide in one place and gone in the next.
          const beach = 0.07 + bumps(3, 1100) * 0.16
          if (closeBy && sea < beach) soil = mix(soil, SAND, closeBy * smooth(beach, beach * 0.6, sea))
          soil = soil.map((part) => Math.min(255, part * light)) as Color
          const wet = Math.min(1, Math.max(0, 0.5 - fresh / pixel))
          if (wet) {
            const river = sea < 1 ? mix(color, RIVER, smooth(0, 1, sea)) : RIVER
            soil = mix(soil, river, wet * (1 - 0.06 * smooth(0, 1, sea)))
          }
          if (foam[i]) soil = mix(soil, FOAM, Math.min(0.95, Math.max(0, foam[i])))
          color = mix(color, soil, land)
          // A thin shore, for as long as there's no beach to see.
          if (land < 1) color = mix(color, [60, 70, 66], 0.35 * (1 - groves) * (1 - smooth(1.5 * pixel, 0, fresh)))
        }
        // Water isn't the same everywhere either.
        if (sea < 0 || fresh < 0) color = color.map((part) => part * (1 + bumps(4, 1400) * 0.05 * closeBy)) as Color
        for (const { city, drawn } of there) {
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
          owners[at] = map.owners[Math.floor(by * map.finer) * row + Math.floor(bx * map.finer)]
        }
      }
    }
    return { pixels, owners }
  }

  return { paintTile, dryAround, straightened, KM_PER_DEGREE }
}
