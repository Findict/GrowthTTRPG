// An Orian city, as in the late middle ages: roughly a rectangle, turned to face the water, with narrow streets that are
// never quite straight. Houses stand wall to wall with their gables to the street, with only thin strips of green in
// between. The old city in the middle is the densest, and the only part with a wall.

import type { Builder } from './city.ts'
import { bump, hex, mix, smooth, type Color } from './paint.ts'
import { BACK, buildHarbour, SHORE, straighter } from './veldhaven.ts'
import { circle, cut, inset, longest, middleOf, sidesOf, strip, surface, type Point } from './shapes.ts'

const STREET = hex('#a99878')
const PAVED = hex('#b8a98c')
const YARD = hex('#9c8c66')
const KITCHEN_GARDEN = hex('#8b9155')
const GRASS = hex('#8f9c58')
const ROAD = hex('#b8a47a')
const STONE = hex('#aca08a')
const PALE = hex('#d6cbb2')
const PLASTER = ['#ddcfb0', '#d3c19b', '#e2d8c0', '#c9b48c', '#d2b592', '#bfae92'].map(hex)
const ROOFS = ['#9a5a40', '#8a4d38', '#a5664a', '#7c4a3a', '#94604a', '#86583f', '#75503f'].map(hex)
const SLATE = hex('#5f666b')
const LEAD = hex('#6f8580')
const THATCH = hex('#9c8656')
const FIELDS = ['#c4ae62', '#b39d5b', '#a78a5c', '#cbb873', '#98935a', '#8f7a54', '#a9a260', '#bba568'].map(hex)

export function buildOrian(builder: Builder) {
  const { id, R, half, key, random, pick, dryAt, isDry, inland, flat, field, house, box, tower, tree, harbour } = builder
  /** With a harbour of its own. */
  const isCapital = id === 'veldhaven'
  // Along the water, and away from it.
  const back = isCapital ? BACK : inland([0, 0], 300)
  const along: Point = [-back[1], back[0]]
  /** Everything's a bit crooked: no street is straight for long. */
  const at = (u: number, v: number): Point => {
    const much = isCapital ? straighter(v) : 1
    const [du, dv] = [bump(u / 210 + key, v / 210, 3.5) * 26 + bump(u / 70, v / 70, 6.5) * 5, bump(u / 210, v / 210 + key, 8.5) * 26 + bump(u / 70, v / 70, 1.5) * 5].map((by) => by * much)
    return [along[0] * (u + du) + back[0] * (v + dv), along[1] * (u + du) + back[1] * (v + dv)]
  }
  const crooked = (plan: Point[]) => plan.map(([u, v]) => at(u, v))
  const area = (u0: number, v0: number, u1: number, v1: number): Point[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]

  /** The whole city, and the old city: half of how large they are. */
  const [cityU, cityV] = [R * 0.86, R * 0.68]
  const [oldU, oldV] = [R * 0.36, R * 0.28]
  /** How far to the edge of the city: 1 is where it ends. */
  const outAt = (u: number, v: number) => Math.max(Math.abs(u) / cityU, Math.abs(v) / cityV)

  // ---------- Around the city ----------

  // The fields: long, narrow strips, a few families to each field.
  const [fieldU, fieldV] = [230, 170]
  for (let j = -11; j <= 11; j++) {
    for (let i = -9; i <= 9; i++) {
      const [u, v] = [i * fieldU, j * fieldV]
      const [mu, mv] = [u + fieldU / 2, v + fieldV / 2]
      const out = outAt(mu, mv)
      if (out < 1.12 || (isCapital && v < -SHORE + 60) || random() < smooth(1.3, 2.5, out) * 0.9) continue
      const plan = area(u + 5, v + 5, u + fieldU - 5, v + fieldV - 5)
      const shape = crooked(plan)
      if (!isDry(shape, 30) || Math.max(...shape.flat().map(Math.abs)) > half - 40) continue
      const across = random() < 0.5
      const strips = 6 + Math.floor(random() * 6)
      const base = pick(FIELDS)
      for (let n = 0; n < strips; n++) {
        const [a, b] = [n / strips, (n + 0.93) / strips]
        const [long, wide] = [fieldU - 10, fieldV - 10]
        const part = across ? area(u + 5 + long * a, v + 5, u + 5 + long * b, v + 5 + wide) : area(u + 5, v + 5 + wide * a, u + 5 + long, v + 5 + wide * b)
        field(crooked(part), mix(base, pick(FIELDS), 0.65))
      }
      if (random() < 0.16) farm(u + 20, v + 18)
      else if (random() < 0.3) for (let n = 0; n < 12; n++) if (random() < 0.5) tree(at(u + 6 + (n / 12) * (fieldU - 12), v + 1 + random() * 3))
    }
  }
  function farm(u: number, v: number) {
    flat(crooked(area(u - 6, v - 6, u + 40, v + 32)), YARD)
    house(crooked(area(u, v, u + 19, v + 9)), { high: 3.6, roof: 5, wall: pick(PLASTER), tiles: THATCH, timber: true })
    house(crooked(area(u + 25, v + 4, u + 34, v + 26)), { high: 4, roof: 5.5, wall: hex('#8d7555'), tiles: random() < 0.5 ? THATCH : pick(ROOFS) })
    tree(at(u + 8, v + 20))
  }

  // Roads out of the four gates, with houses along them just outside the city.
  for (const [u, v, du, dv] of [[1, 0, 1, 0], [-1, 0, -1, 0], [0, 1, 0, 1]]) {
    let [x, y] = at(u * cityU * 0.6, v * cityV * 0.6)
    const straight = at(u * cityU, v * cityV)
    let way = Math.atan2(straight[1] - y, straight[0] - x)
    for (let n = 0; n < 240; n++) {
      const to: Point = [x + Math.cos(way) * 25, y + Math.sin(way) * 25]
      if (dryAt(...to) < 25 || Math.max(...to.map(Math.abs)) > half - 20) break
      const out = Math.hypot(...to) / R
      const part = 1 - smooth(2.2, 2.9, out)
      flat(strip([x, y], to, 7), ROAD, part)
      flat(circle(to, 3.5), ROAD, part)
      if (out > 0.85) way += bump(n * 0.15, du * 9 + dv * 5, key) * 0.14
      ;[x, y] = to
    }
  }

  // ---------- Streets and blocks ----------

  /**
   * Cut in two over and over, until the parts are as large as a block. `streets`: how wide the next streets are.
   */
  function blocks(plan: Point[], upTo: number, street: number): Point[][] {
    if (surface(plan) < upTo * (0.7 + random() * 0.8)) return [plan]
    const [dx, dy] = longest(plan)
    // Not quite straight across.
    const turn = (random() - 0.5) * 0.22
    const [nx, ny] = [dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn)]
    const far = plan.map(([u, v]) => u * nx + v * ny)
    const [from, to] = [Math.min(...far), Math.max(...far)]
    const middle = from + (to - from) * (0.36 + random() * 0.28)
    // Now and then a strip of green along the street.
    const isGreen = to - from > 110 && to - from < 330 && random() < 0.3
    const wide = isGreen ? street + 8 : street
    if (isGreen) greens.push(cut(cut(plan, nx, ny, middle + 3.5), -nx, -ny, -(middle - 3.5)))
    return [cut(plan, nx, ny, middle - wide / 2), cut(plan, -nx, -ny, -(middle + wide / 2))].flatMap((part) =>
      part.length > 2 && surface(part) > 60 ? blocks(part, upTo, Math.max(6, street * 0.9)) : [],
    )
  }
  const greens: Point[][] = []

  // The market in the middle, with the church next to it.
  const MARKET = { u: 62, v: 42 }
  const CHURCH = 116
  const [mainU, mainV] = [6.5, 6.5]
  const old = [
    // Next to the market and the church.
    area(-oldU + 9, -MARKET.v, -MARKET.u - CHURCH, MARKET.v),
    area(MARKET.u, mainV, oldU - 9, MARKET.v),
    area(MARKET.u, -MARKET.v, oldU - 9, -mainV),
    // On both sides of the street from the water to the land.
    area(-oldU + 9, MARKET.v, -mainU, oldV - 9),
    area(mainU, MARKET.v, oldU - 9, oldV - 9),
    area(-oldU + 9, -oldV + 9, -mainU, -MARKET.v),
    area(mainU, -oldV + 9, oldU - 9, -MARKET.v),
  ].flatMap((plan) => blocks(inset(plan, 1.5), 2300, 9.5))

  /** Between the wall and the houses outside it. */
  const MOAT = 24
  const [outU, outV] = [oldU + MOAT, oldV + MOAT]
  const bottom = isCapital ? -SHORE + 78 : -cityV * 1.5
  const newer = [
    area(-cityU, -outV, -outU, -mainV), area(-cityU, mainV, -outU, outV),
    area(outU, -outV, cityU, -mainV), area(outU, mainV, cityU, outV),
    area(-cityU, outV + 5, -mainU, cityV), area(mainU, outV + 5, cityU, cityV),
    area(-cityU, bottom, -mainU, -outV - 5), area(mainU, bottom, cityU, -outV - 5),
  ].flatMap((plan) => blocks(plan, 3000, 10.5))

  const isBuilt = (plan: Point[]) => {
    const [u, v] = middleOf(plan)
    if (isCapital && v < -SHORE + 60) return false
    // Ragged at the edge, except along the water.
    const out = Math.max(Math.abs(u) / cityU, v / cityV)
    return out + bump(u / 130, v / 130, key) * 0.3 < 0.97 && random() > smooth(0.75, 1.05, out) * 0.4
  }
  const outside = newer.filter((plan) => isBuilt(plan) && crooked(plan).some(([x, y]) => dryAt(x, y) > 12))
  for (const plan of outside) flat(widened(crooked(plan), 5.5), STREET)
  flat(crooked(area(-oldU, -oldV, oldU, oldV)), STREET)
  for (const plan of greens) {
    const shape = crooked(plan)
    const [u, v] = middleOf(plan)
    if (shape.length < 3 || !isDry(shape, 10) || outAt(u, v) > 0.85) continue
    flat(shape, GRASS)
    const { from, to, long } = sidesOf(shape).reduce((most, side) => (side.long > most.long ? side : most))
    const [cx, cy] = middleOf(shape)
    for (let far = 8; far < long - 5; far += 14 + random() * 22) {
      const part = far / long - 0.5
      tree([cx + (to[0] - from[0]) * part, cy + (to[1] - from[1]) * part], 2.4 + random())
    }
  }

  // ---------- Houses ----------

  /** Two rows with their backs to each other. Every house is a bit different. */
  function row(block: Point[], isOld: boolean) {
    if (block.length < 3 || surface(block) < 50) return
    if (isDry(block, 8)) flat(block, YARD)
    const [dx, dy] = longest(block)
    const [nx, ny] = [-dy, dx]
    const asides = block.map(([x, y]) => x * nx + y * ny)
    const [low, high] = [Math.min(...asides), Math.max(...asides)]
    const rows = high - low < 17 ? 1 : 2
    const middle = (low + high) / 2 + (random() - 0.5) * 3
    for (let side = 0; side < rows; side++) {
      const way = side ? 1 : -1
      const lots = rows === 1 ? block : cut(block, nx * -way, ny * -way, middle * -way)
      if (lots.length < 3) continue
      const alongs = lots.map(([x, y]) => x * dx + y * dy)
      const end = Math.max(...alongs)
      for (let far = Math.min(...alongs); far < end - 1; ) {
        let wide = (isOld ? 4.8 : 5.5) + random() ** 1.6 * 7
        if (end - far - wide < 4.5) wide = end - far
        const [a, b] = [far, far + wide]
        far = b
        // Some lots are empty: a yard, a passage or a kitchen garden.
        const lot = cut(cut(lots, dx, dy, b - 0.05), -dx, -dy, -(a + 0.05))
        if (lot.length < 3 || surface(lot) < 14) continue
        if (random() < (isOld ? 0.03 : 0.22)) {
          if (random() < 0.45 && isDry(lot, 10)) flat(inset(lot, 0.6), KITCHEN_GARDEN)
          continue
        }
        // From the street to the yard behind it.
        const front = rows === 1 ? high : side ? high : -low
        const deep = Math.min((high - low) / rows, (isOld ? 10 : 8.5) + random() * 4.5)
        const [ox, oy] = [nx * way, ny * way]
        const base = rows === 1 ? lot : cut(lot, -ox, -oy, -(front - deep))
        if (base.length < 3 || surface(base) < 14 || !isDry(base, 8)) continue
        const isGable = wide < 9 ? random() < 0.72 : random() < 0.15
        const storeys = isOld ? 2 + Math.floor(random() * 1.4) : 1 + Math.floor(random() * 1.7)
        const span = isGable ? wide : deep
        house(base, {
          high: 0.6 + storeys * 2.6 + random() * 0.8,
          roof: Math.min(5.5, span * (0.46 + random() * 0.12)),
          wall: random() < 0.12 ? STONE : pick(PLASTER),
          tiles: roofOf(isOld),
          along: isGable ? [nx, ny] : [dx, dy],
          timber: random() < 0.45,
          chimney: random() < 0.6,
        })
        // A shed in the yard.
        const yard = rows === 1 ? [] : inset(cut(lot, ox, oy, front - deep - 1.5), 0.4)
        if (yard.length > 2 && surface(yard) > 16 && random() < 0.5 && isDry(yard, 9)) {
          house(yard, { high: 2.6 + random(), roof: 1.8, wall: hex('#927a5a'), tiles: random() < 0.3 ? THATCH : pick(ROOFS) })
        }
      }
    }
  }
  const roofOf = (isOld: boolean): Color => {
    const which = random()
    const color = which < 0.08 ? SLATE : which < (isOld ? 0.09 : 0.2) ? THATCH : pick(ROOFS)
    return mix(color, hex('#6b5a48'), random() * 0.3)
  }
  for (const plan of old) row(crooked(plan), true)
  for (const plan of outside) row(crooked(plan), false)

  // ---------- The market and the church ----------

  flat(crooked(area(-MARKET.u - CHURCH + 2, -MARKET.v + 1, MARKET.u - 1, MARKET.v - 1)), PAVED)
  // The church: a nave with a lower aisle on both sides, a transept, and a tower at the front. In straight lines.
  const [cx, cy] = at(-MARKET.u - CHURCH / 2 + 2, 0)
  const near = (u: number, v: number): Point => [cx + along[0] * u + back[0] * v, cy + along[1] * u + back[1] * v]
  const part = (u0: number, v0: number, u1: number, v1: number) => [near(u0, v0), near(u1, v0), near(u1, v1), near(u0, v1)]
  house(part(-38, 6, 26, 15), { high: 9, roof: 3, wall: PALE, tiles: LEAD })
  house(part(-38, -6.5, 26, 6.5), { high: 18, roof: 9, wall: PALE, tiles: SLATE })
  house(part(-38, -15, 26, -6), { high: 9, roof: 3, wall: PALE, tiles: LEAD })
  house(part(-20, -23, -7, 23), { high: 18, roof: 8.5, wall: PALE, tiles: SLATE, along: back })
  house(part(26, -7.5, 41, 7.5), { high: 38, roof: 20, wall: PALE, tiles: SLATE, hip: true, along })
  tower(near(-42, 0), 7, 14, PALE, SLATE, 7)

  // The town hall and a covered well on the market, and stalls.
  const hall = (u0: number, v0: number, u1: number, v1: number) => crooked(area(u0, v0, u1, v1))
  house(hall(-2, 20, 38, 35), { high: 12, roof: 8, wall: PALE, tiles: pick(ROOFS), chimney: true })
  house(hall(38, 22, 46, 30), { high: 23, roof: 10, wall: PALE, tiles: SLATE, hip: true })
  box(circle(at(6, -4), 2.6, 8), 1.2, STONE)
  for (let n = 0; n < 34; n++) {
    const [u, v] = [-6 + (n % 9) * 6.6 + random() * 2, -33 + Math.floor(n / 9) * 7.5 + random() * 1.5]
    if (Math.hypot(u - 6, v + 4) < 7 || random() < 0.25) continue
    house(hall(u, v, u + 3.4, v + 2.6), { high: 2, roof: 0.9, wall: hex('#8d7555'), tiles: pick(['#b9a27a', '#a8483a', '#c9b98f', '#6b7c86'].map(hex)) })
  }

  // ---------- The wall around the old city ----------

  // A dry ditch, with grass.
  const corners: Point[] = [[-oldU, -oldV], [oldU, -oldV], [oldU, oldV], [-oldU, oldV]]
  corners.forEach((from, n) => {
    const to = corners[(n + 1) % 4]
    const long = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [du, dv] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
    const [ou, ov] = [dv, -du]
    const spot = (far: number, out = 0) => at(from[0] + du * far + ou * out, from[1] + dv * far + ov * out)
    const GATE = 5
    const PIECE = 9
    const gate = long / 2
    for (let far = 0; far < long; far += PIECE) {
      const [a, b] = [far, Math.min(long, far + PIECE)]
      const ditch = [spot(a, 4), spot(b, 4), spot(b, 17), spot(a, 17)]
      if (Math.abs((a + b) / 2 - gate) > GATE + 6 && isDry(ditch, 6)) {
        flat(ditch, GRASS)
        flat([spot(a, 7), spot(b, 7), spot(b, 13), spot(a, 13)], hex('#7b7a50'))
      }
      const [low, high] = [Math.min(b, gate - GATE), Math.max(a, gate + GATE)]
      if (a < low && dryAt(...spot(a)) > 5) box(strip(spot(a), spot(low), 3.6), 9, STONE)
      if (high < b && dryAt(...spot(b)) > 5) box(strip(spot(high), spot(b), 3.6), 9, STONE)
    }
    // Two round towers at the gate, and one every so often.
    for (const side of [-1, 1]) tower(spot(gate + side * (GATE + 4)), 5, 15, STONE, pick(ROOFS), 9)
    const count = Math.round(long / 75)
    for (let i = 0; i < count; i++) {
      const far = (i / count) * long
      if (Math.abs(far - gate) < 24 || dryAt(...spot(far)) < 8) continue
      if (i % 3) tower(spot(far), 4.2, 12.5, STONE)
      else tower(spot(far), 5, 13, STONE, pick(ROOFS), 8)
    }
  })

  if (isCapital) buildHarbour(builder)
  else harbour(([x, y]) => {
    const [u, v] = [x * along[0] + y * along[1], x * back[0] + y * back[1]]
    return Math.abs(u) < cityU * 0.75 && v < 0 && v > -R
  }, 130, 62)

  return { key, size: R * 1.75, along, square: true }
}

/** Larger, by as much on every side. */
function widened(shape: Point[], by: number): Point[] {
  const sides = sidesOf(shape)
  return sides.flatMap(({ from, to, out }): Point[] => [
    [from[0] + out[0] * by, from[1] + out[1] * by],
    [to[0] + out[0] * by, to[1] + out[1] * by],
  ])
}
