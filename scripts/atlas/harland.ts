// A draft for the cities of Harland's elves: round, with a wall around all of it, and blocks like the cells of a honeycomb
// around small gardens. Pale stone, blue and green roofs, and pointed towers.

import type { Builder } from './city.ts'
import { bump, hex, smooth } from './paint.ts'
import { circle, cut, fromSide, inset, longest, middleOf, strip, surface, type Point } from './shapes.ts'

const STREET = hex('#b0a690')
const PAVED = hex('#c2b9a3')
const YARD = hex('#9a9468')
const GRASS = hex('#909c5c')
const ROAD = hex('#c9ba94')
const STONE = hex('#b9b3a4')
const WALLS = ['#d9d3c2', '#cdc6b4', '#e0dac8', '#c4bfb0'].map(hex)
const ROOFS = ['#55707a', '#5f7a7c', '#4c6473', '#607a6c', '#667585', '#6d6a62'].map(hex)
const SPIRE = hex('#456378')
const FIELDS = ['#b8a861', '#a39a5c', '#949a5a', '#c4b374', '#97865a'].map(hex)

export function buildHarland({ R, half, key, random, pick, dryAt, isDry, flat, field, house, box, tower, tree, harbour }: Builder) {
  const wallAt = (angle: number) => R * (0.95 + bump(Math.cos(angle) * 1.2 + key, Math.sin(angle) * 1.2, 0.5) * 0.05)
  const isInside = ([x, y]: Point) => Math.hypot(x, y) < wallAt(Math.atan2(y, x))

  // The main roads, from the middle to the gates and on. Not into the water.
  const roads: Point[][] = []
  const gates = 6
  for (let n = 0; n < gates; n++) {
    let way = ((n + 0.5) / gates) * 2 * Math.PI
    const road: Point[] = [[0, 0]]
    while (road.length < 160) {
      const [x, y] = road[road.length - 1]
      const next: Point = [x + Math.cos(way) * 30, y + Math.sin(way) * 30]
      if (dryAt(...next) < 40 || Math.max(...next.map(Math.abs)) > half - 20) break
      road.push(next)
      // Straight in the city, winding outside it.
      if (!isInside(next)) way += bump(road.length * 0.18, n * 7.3, key) * 0.12
    }
    if (road.length > 5) roads.push(road)
  }
  const fromRoad = ([x, y]: Point) => {
    let least = Infinity
    for (const road of roads) {
      for (let i = 1; i < road.length; i++) {
        const [[ax, ay], [bx, by]] = [road[i - 1], road[i]]
        const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / 900))
        least = Math.min(least, Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y))
      }
    }
    return least
  }

  /** A honeycomb of about this size. `loose`: how irregular, from 0. */
  function cells(spacing: number, reach: number, loose: number): Point[][] {
    const site = (i: number, j: number): Point => [
      (i + (j & 1) * 0.5 + bump(i * 3.7 + key, j * 5.1, spacing) * loose) * spacing,
      (j * 0.866 + bump(i * 4.3, j * 2.9 + key, spacing + 9) * loose) * spacing,
    ]
    const found: Point[][] = []
    const many = Math.ceil(reach / spacing / 0.86) + 1
    for (let j = -many; j <= many; j++) {
      for (let i = -many; i <= many; i++) {
        const [x, y] = site(i, j)
        if (Math.hypot(x, y) > reach) continue
        const far = spacing * 2
        let cell: Point[] = [[x - far, y - far], [x + far, y - far], [x + far, y + far], [x - far, y + far]]
        for (let dj = -2; dj <= 2; dj++) {
          for (let di = -2; di <= 2; di++) {
            if (!di && !dj) continue
            const [ox, oy] = site(i + di, j + dj)
            cell = cut(cell, ox - x, oy - y, (ox * ox + oy * oy - x * x - y * y) / 2)
          }
        }
        if (cell.length > 2) found.push(cell)
      }
    }
    return found
  }

  // ---------- Around the city ----------

  for (const cell of cells(210, R * 2.3, 0.12)) {
    const spot = middleOf(cell)
    const out = Math.hypot(...spot) / R
    if (cell.some(isInside) || random() < smooth(1.2, 2.2, out) * 0.95) continue
    const shape = inset(cell, 7)
    if (shape.length < 3 || !isDry(shape, 25) || Math.max(...shape.flat().map(Math.abs)) > half - 30) continue
    field(shape, pick(FIELDS))
    // An orchard on some.
    if (random() < 0.3) for (let n = 0; n < 25; n++) tree([spot[0] + ((n % 5) - 2) * 18, spot[1] + (Math.floor(n / 5) - 2) * 18])
  }
  for (const road of roads) {
    road.slice(1).forEach((to, i) => {
      const part = 1 - smooth(2, 2.7, Math.hypot(...to) / R)
      flat(strip(road[i], to, 8), ROAD, part)
      flat(circle(to, 4), ROAD, part)
    })
  }

  // ---------- The city itself ----------

  const outline = Array.from({ length: 96 }, (_, n): Point => {
    const angle = (n / 96) * 2 * Math.PI
    return [Math.cos(angle) * wallAt(angle), Math.sin(angle) * wallAt(angle)]
  })
  flat(outline, STREET)

  /** Split over and over, until every part is about as large as a house with its yard. */
  function lots(shape: Point[], upTo: number): Point[][] {
    if (surface(shape) < upTo * (0.8 + random() * 0.6)) return [shape]
    const [dx, dy] = longest(shape)
    const far = shape.map(([x, y]) => x * dx + y * dy)
    const [from, to] = [Math.min(...far), Math.max(...far)]
    const at = from + (to - from) * (0.45 + random() * 0.1)
    return [cut(shape, dx, dy, at), cut(shape, -dx, -dy, -at)].flatMap((part) => (part.length > 2 ? lots(part, upTo) : []))
  }
  const SQUARE = 75
  for (const cell of cells(92, R * 1.05, 0.07)) {
    const shape = cell.map(([x, y]): Point => {
      const by = Math.min(1, (wallAt(Math.atan2(y, x)) - 15) / (Math.hypot(x, y) || 1))
      return [x * by, y * by]
    })
    const spot = middleOf(shape)
    if (!isInside(spot)) continue
    const block = inset(shape, 4.5)
    if (block.length < 3 || surface(block) < 400) continue
    const out = Math.hypot(...spot)
    if (out > SQUARE) flat(block, YARD)
    // A grove now and then.
    const isGrove = random() < 0.05
    if (isGrove) flat(block, GRASS)
    for (let n = 0; n < (isGrove ? 22 : 3); n++) {
      const [angle, away] = [random() * 2 * Math.PI, Math.sqrt(random()) * (isGrove ? 34 : 10)]
      const at: Point = [spot[0] + Math.cos(angle) * away, spot[1] + Math.sin(angle) * away]
      if (out > SQUARE && fromRoad(at) > 12) tree(at)
    }
    if (isGrove) continue
    for (const lot of lots(block, 120)) {
      const at = middleOf(lot)
      if (Math.hypot(...at) < SQUARE + 10 || fromRoad(at) < 10 || random() < 0.05 || fromSide(block, at) > 24) continue
      const base = inset(lot, 0.35)
      if (base.length < 3 || !isDry(base, 9) || surface(base) < 28) continue
      const high = 5 + random() * 3 + (1 - out / R) * 3
      house(base, { high, roof: 5 + random() * 2, wall: pick(WALLS), tiles: pick(ROOFS), hip: base.length !== 4, timber: random() < 0.25, chimney: random() < 0.4 })
      if (random() < 0.03) tower(at, 4, high + 10, pick(WALLS), SPIRE)
    }
  }
  for (const road of roads) {
    road.slice(1).forEach((to, i) => {
      if (!isInside(to)) return
      flat(strip(road[i], to, 8), PAVED)
      flat(circle(to, 4), PAVED)
    })
  }

  // A palace of towers in the middle.
  flat(circle([0, 0], SQUARE), PAVED)
  flat(circle([0, 0], 62, 24), GRASS)
  box(circle([0, 0], 34, 8), 6, STONE)
  for (let n = 0; n < 6; n++) {
    const angle = (n / 6) * 2 * Math.PI
    tower([Math.cos(angle) * 30, Math.sin(angle) * 30], 6, 26, WALLS[0], SPIRE, 18)
    tree([Math.cos(angle + 0.5) * 52, Math.sin(angle + 0.5) * 52], 5)
    tree([Math.cos(angle + 0.2) * 50, Math.sin(angle + 0.2) * 50], 4)
  }
  tower([0, 0], 13, 46, WALLS[2], SPIRE, 34)

  // The wall, open at the gates and along the water.
  const wall = outline.flatMap((from, n): Point[] => {
    const to = outline[(n + 1) % outline.length]
    return [0, 1, 2].map((k) => [from[0] + ((to[0] - from[0]) * k) / 3, from[1] + ((to[1] - from[1]) * k) / 3])
  })
  const stands = wall.map((spot) => dryAt(...spot) > 14 && fromRoad(spot) > 9)
  wall.forEach((spot, n) => {
    const [before, after] = [stands[(n + wall.length - 1) % wall.length], stands[(n + 1) % wall.length]]
    if (stands[n] && after) box(strip(spot, wall[(n + 1) % wall.length], 5), 10, STONE)
    if (stands[n] && !(before && after)) tower(spot, 6, 18, STONE, SPIRE)
    else if (stands[n] && n % 16 === 0) tower(spot, 5, 14, STONE, SPIRE)
  })

  harbour(isInside, 140, 62)

  return { key, size: R * 2, along: [1, 0] as Point, square: false }
}
