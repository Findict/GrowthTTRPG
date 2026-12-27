// The harbour of Veldhaven, on Merkul Bay. The little peninsula south of the city curls around it like a crescent moon, with
// a lighthouse on its tip and warehouses along its quay. In the middle is an island like a star: the palace, in a fortress.
// A bridge goes there in line with the city's main street. A chain closes the harbour, and a canal goes to the Merkul.
//
// This is the only city that changes the land it's on: "reshape" is used for the coast itself too (detail.ts).
//
// Places are in metres from the middle of the harbour: along the quay (u, to the southeast), and out to sea (w).

import type { Builder } from './city.ts'
import { bump, hex, mix, smooth } from './paint.ts'
import { circle, inset, strip, type Point } from './shapes.ts'

/** From the city's middle out to sea, and how far the middle of the harbour is that way. */
const OUT: Point = [-0.62, 0.7846]
const ALONG: Point = [0.7846, 0.62]
const AWAY = 1430
/** The harbour is round on the sea's side, and has a straight quay along the city. */
const BASIN = 690
const QUAY = -790
/** The crescent ends here, and the breakwater on the other side of the entrance there. */
const TIP = -70
const MOLE = { u: -735, from: QUAY - 20, to: -330, wide: 26 }
/** `end`: it gets to the river before this. */
const CANAL = { w: -440, wide: 26, end: 3150 }
const STAR = { points: 8, outer: 205, inner: 138 }

/** Which way is away from the water, for the city's streets. */
export const BACK: Point = [-OUT[0], -OUT[1]]
/** How far the quay is from the city's middle. */
export const SHORE = AWAY + QUAY

const place = (u: number, w: number): Point => [ALONG[0] * u + OUT[0] * (AWAY + w), ALONG[1] * u + OUT[1] * (AWAY + w)]
const starAt = (n: number): Point => {
  const [angle, away] = [(n / STAR.points) * Math.PI, n % 2 ? STAR.outer : STAR.inner]
  return [Math.cos(angle) * away, Math.sin(angle) * away]
}
/** How wide the crescent is: less and less towards its tip. `part`: from 0 at the start to 1 at the tip. */
const widthAt = (part: number) => 250 - 135 * part
/** The part of the crescent a place is next to. */
const partOf = (u: number, w: number) => (w < 0 && u > 0 ? 0 : Math.min(1, (w < 0 ? Math.PI : Math.atan2(w, u)) / Math.PI))

/**
 * How far a place is from the sea and from fresh water (metres, below 0 is in it), when it was this far. `x` and `y` are
 * from the city's middle, to the east and to the south.
 */
export function reshape(x: number, y: number, sea: number, fresh: number): [number, number] {
  const [u, w] = [x * ALONG[0] + y * ALONG[1], x * OUT[0] + y * OUT[1] - AWAY]
  const r = Math.hypot(u, w)
  const canal = Math.max(Math.abs(w - CANAL.w) - CANAL.wide / 2, BASIN - 30 - u, u - CANAL.end, -fresh - 8)
  if (r > 1700) return [Math.min(sea, canal), fresh]
  const rough = bump(x / 130, y / 130, 5.5) * 24 + bump(x / 45, y / 45, 9.5) * 9 + bump(x / 14, y / 14, 2.5) * 3

  // What there was of the peninsula, out at sea, makes room for the crescent.
  let land = Math.min(sea, Math.max((r - 1300) * (r > 1300 ? 9 : 1), -w - 90 + rough))
  // The quay, and the ground right behind it.
  land = Math.max(land, Math.min(QUAY - w, w + 1150, u + 800 + rough, 940 + rough - u))
  // The crescent, with a round end.
  const outer = BASIN + widthAt(partOf(u, w)) + rough
  const body = w < 0 && u > 0 ? Math.min(u - BASIN, outer - u, w - QUAY + 50) : Math.min(r - BASIN, outer - r)
  const tip: Point = [-Math.sqrt((BASIN + 57) ** 2 - TIP ** 2), TIP]
  const crescent = Math.max(w < TIP && u < 0 ? -Infinity : body, 62 + rough * 0.5 - Math.hypot(u - tip[0], w - tip[1]))
  land = Math.max(land, crescent)
  // All water inside it, except for the island.
  land = Math.min(land, Math.max(r - BASIN, 0) || -Math.max(BASIN - r, 0.01))
  if (Math.abs(u) < BASIN && w > QUAY && w < 0) land = Math.min(land, -Math.min(BASIN - Math.abs(u), w - QUAY))
  land = Math.max(land, starEdge(u, w))
  land = Math.max(land, Math.min(MOLE.wide - Math.abs(u - MOLE.u), w - MOLE.from, MOLE.to - w))
  land = Math.min(land, canal)
  // The river makes room too, right around it.
  return [land, Math.max(fresh, crescent > 0 ? Math.min(crescent, 200) : crescent * 8)]
}

/** How far inside the star a place is. */
function starEdge(u: number, w: number): number {
  const step = Math.PI / STAR.points
  // The same for all of its points: folded into half of one.
  let angle = Math.abs(((Math.atan2(w, u) + Math.PI * 4) % (step * 2)))
  if (angle > step) angle = step * 2 - angle
  const r = Math.hypot(u, w)
  const [px, py] = [Math.cos(angle) * r, Math.sin(angle) * r]
  const [ax, ay, bx, by] = [STAR.inner, 0, Math.cos(step) * STAR.outer, Math.sin(step) * STAR.outer]
  const long = Math.hypot(bx - ax, by - ay)
  return -((px - ax) * (by - ay) - (py - ay) * (bx - ax)) / long
}

const PAVED = hex('#c3b698')
const SETTS = hex('#b3a486')
const GRASS = hex('#8f9c58')
const LAWN = hex('#93a65c')
const STONE = hex('#b5aa95')
const PALE = hex('#e0d6bf')
const WHITE = hex('#ece5d4')
const BRICK = ['#a8694c', '#b27a58', '#9a6248', '#c2a27c', '#cdb793'].map(hex)
const ROOFS = ['#9a5a40', '#8a4d38', '#a5664a', '#7c4a3a', '#86583f'].map(hex)
const SLATE = hex('#566270')
const COPPER = hex('#6fa092')
const GOLD = hex('#e3b84a')

export function buildHarbour({ random, pick, flat, house, box, tower, dome, tree, pier, ship }: Builder) {
  const area = (u0: number, w0: number, u1: number, w1: number) => [place(u0, w0), place(u1, w0), place(u1, w1), place(u0, w1)]
  /** Around the harbour: `far` from its edge, at an angle from 0 (southeast) to π (northwest). */
  const ring = (angle: number, far: number) => place(Math.cos(angle) * (BASIN + far), Math.sin(angle) * (BASIN + far))
  const arc = (from: number, to: number, near: number, far: number) => [ring(from, near), ring(to, near), ring(to, far), ring(from, far)]

  // ---------- The quay along the city ----------

  flat(area(-790, QUAY - 40, 935, QUAY), PAVED)
  // Warehouses with their gables to the water, and an open square in the middle, in front of the bridge.
  for (let u = -770; u < 900; ) {
    const wide = 11 + random() * 5
    if (Math.abs(u + wide / 2) > 75 && random() > 0.05) {
      house(area(u, QUAY - 62 - random() * 5, u + wide - 0.4, QUAY - 33), { high: 10 + random() * 4, roof: 6.5, wall: pick(BRICK), tiles: pick(ROOFS), along: OUT })
    }
    u += wide
  }
  flat(area(-78, QUAY - 75, 78, QUAY), PAVED)
  // The sea gate: two square towers with an arch in between, and a customs house on both sides.
  for (const side of [-1, 1]) {
    house(area(side * 17 - 6, QUAY - 36, side * 17 + 6, QUAY - 24), { high: 26, roof: 12, wall: PALE, tiles: SLATE, hip: true })
    house(area(side * 52 - 20, QUAY - 58, side * 52 + 20, QUAY - 42), { high: 13, roof: 7, wall: PALE, tiles: COPPER, along: ALONG })
    tree(place(side * 40, QUAY - 14))
    tree(place(side * 60, QUAY - 14))
  }
  box(area(-11, QUAY - 33, 11, QUAY - 27), 19, PALE, 12)
  // Piers to the left and right of the bridge.
  for (let u = -590; u <= 600; u += 85) if (Math.abs(u) > 120) pier(place(u, QUAY), OUT, 95 + random() * 45)
  cranes((far) => place(far, QUAY - 9), [-540, -370, -200, 200, 370, 540], ALONG)

  // ---------- The bridge to the island ----------

  const [start, end] = [QUAY - 6, -STAR.inner - 6]
  const arches = 18
  for (let n = 0; n <= arches; n++) {
    const w = start + ((end - start) * n) / arches
    if (n && n < arches) box(area(-7.5, w - 3, 7.5, w + 3), 8, STONE)
  }
  // In short pieces, so ships and pillars can be in front of it.
  for (let n = 0; n < arches; n++) {
    const [a, b] = [start + ((end - start) * n) / arches, start + ((end - start) * (n + 1)) / arches]
    box(area(-6, a, 6, b), 10.5, PALE, 7.5)
  }
  for (const n of [6, 12]) {
    const w = start + ((end - start) * n) / arches
    for (const side of [-1, 1]) tower(place(side * 9, w), 3.6, 22, PALE, COPPER, 9)
  }

  // ---------- The star ----------

  const star = Array.from({ length: STAR.points * 2 }, (_, n) => place(...starAt(n)))
  const middle = place(0, 0)
  // Shapes can't have dents: each point of the star is one of its own.
  const spread = (by: number) => star.map(([x, y]): Point => [middle[0] + (x - middle[0]) * by, middle[1] + (y - middle[1]) * by])
  const slices = (by: number) => spread(by).map((from, n, all) => [middle, from, all[(n + 1) % all.length]])
  for (const slice of slices(1.02)) flat(slice, SETTS)
  for (const slice of slices(0.9)) flat(slice, GRASS)
  flat(circle(middle, 126, 40), PAVED)
  star.forEach((from, n) => {
    const to = star[(n + 1) % star.length]
    const inward = ([x, y]: Point): Point => [middle[0] + (x - middle[0]) * 0.965, middle[1] + (y - middle[1]) * 0.965]
    const [a, b] = [inward(from), inward(to)]
    const PARTS = 5
    for (let k = 0; k < PARTS; k++) {
      const spot = (part: number): Point => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part]
      box(strip(spot(k / PARTS), spot((k + 1) / PARTS), 9), 11, STONE)
    }
    // A watchtower on every point.
    if (n % 2) tower(a, 5.5, 17, PALE, COPPER, 9)
  })
  // The palace: four wings around a dome, with gardens in between.
  for (let n = 0; n < 4; n++) {
    const angle = (n / 4) * 2 * Math.PI + Math.PI / 4
    const garden = circle([0, 0], 26, 16).map(([u, w]) => place(u + Math.cos(angle) * 82, w + Math.sin(angle) * 82))
    flat(garden, LAWN)
    flat(inset(garden, 15), hex('#6fa5b8'))
    for (let k = 0; k < 10; k++) {
      const way = (k / 10) * 2 * Math.PI
      tree(place(Math.cos(angle) * 82 + Math.cos(way) * 21, Math.sin(angle) * 82 + Math.sin(way) * 21), 2.6)
    }
  }
  box(area(-34, -34, 34, 34), 4, STONE)
  for (const side of [-1, 1]) {
    house(area(side * 62 - 34, -11, side * 62 + 34, 11), { high: 20, roof: 9, wall: WHITE, tiles: SLATE, along: ALONG })
    house(area(-11, side * 62 - 34, 11, side * 62 + 34), { high: 20, roof: 9, wall: WHITE, tiles: SLATE, along: OUT })
    for (const other of [-1, 1]) tower(place(side * 30, other * 30), 7, 36, WHITE, COPPER, 17)
  }
  tower(middle, 25, 34, WHITE)
  dome(middle, 23, 34, COPPER, GOLD)

  // ---------- The crescent ----------

  const PARTS = 60
  for (let n = 0; n < PARTS; n++) {
    const [a, b] = [(n / PARTS) * Math.PI, ((n + 1) / PARTS) * Math.PI]
    const wide = widthAt((n + 0.5) / PARTS)
    flat(arc(a, b + 0.002, 0, wide - 34), SETTS)
    flat(arc(a, b + 0.002, 0, 20), PAVED)
    if (n > PARTS - 3) continue
    // The wall on the side of the sea.
    box([ring(a, wide - 40), ring(b, wide - 40), ring(b, wide - 35), ring(a, wide - 35)], 9, STONE)
    if (n % 5 === 2) tower(ring(a, wide - 38), 7, 15, STONE, pick(ROOFS), 9)
  }
  // On the side of the city it's straight.
  flat(area(BASIN, QUAY, BASIN + widthAt(0) - 30, 5), SETTS)
  flat(area(BASIN, QUAY, BASIN + 20, 5), PAVED)
  for (let w = QUAY + 30; w < 0; w += 15) {
    if (Math.abs(w + 7 - CANAL.w) > 30) box(area(BASIN + 210, w, BASIN + 215, w + 15), 9, STONE)
  }

  /** Rows of houses along the crescent: how far from the water each begins, and how deep it is. */
  const rows = [
    { near: 24, deep: 24, high: 11, sheds: true },
    { near: 56, deep: 11, high: 8, sheds: false },
    { near: 67.5, deep: 11, high: 8, sheds: false },
    { near: 90, deep: 11, high: 7, sheds: false },
    { near: 101.5, deep: 11, high: 7, sheds: false },
    { near: 126, deep: 11, high: 6, sheds: false },
    { near: 137.5, deep: 11, high: 6, sheds: false },
    { near: 162, deep: 11, high: 6, sheds: false },
  ]
  // The shipyards have the middle of the crescent.
  const isYard = (angle: number) => angle > 1.05 && angle < 1.75
  for (const { near, deep, high, sheds } of rows) {
    const build = (shape: Point[], wide: number, out: Point) =>
      house(shape, {
        high: high + random() * 3,
        roof: sheds ? 6 : 4.5,
        wall: sheds ? pick(BRICK) : mix(pick(BRICK), WHITE, 0.55),
        tiles: pick(ROOFS),
        along: sheds || wide < 9 ? out : undefined,
        timber: !sheds && random() < 0.4,
        chimney: !sheds && random() < 0.5,
      })
    // The straight part, with room for the canal.
    for (let w = QUAY + 20; w < 0; ) {
      const wide = sheds ? 12 + random() * 5 : 6 + random() * 5
      if (Math.abs(w + wide / 2 - CANAL.w) > 34 && random() > 0.06) build(area(BASIN + near, w, BASIN + near + deep, w + wide - 0.3), wide, ALONG)
      w += wide
    }
    for (let angle = 0.01; angle < Math.PI * 0.95; ) {
      const wide = sheds ? 12 + random() * 5 : 6 + random() * 5
      const next = angle + wide / (BASIN + near)
      // Open streets from the water to the wall.
      const isStreet = (angle * 9) % 1 < 0.06
      if (near + deep < widthAt(angle / Math.PI) - 46 && !(isYard(angle) && near < 100) && !isStreet && random() > 0.06) {
        const [s, c] = [Math.sin(angle), Math.cos(angle)]
        build(arc(angle, next - 0.0004, near, near + deep), wide, [ALONG[0] * c + OUT[0] * s, ALONG[1] * c + OUT[1] * s])
      }
      angle = next
    }
  }
  for (let n = 0; n < 70; n++) {
    const angle = random() * 2.6
    const wide = widthAt(angle / Math.PI)
    tree(ring(angle, wide - 28 + random() * 10))
  }
  // Piers all along it, straight into the harbour.
  const inward = (angle: number): Point => {
    const [s, c] = [-Math.sin(angle), -Math.cos(angle)]
    return [ALONG[0] * c + OUT[0] * s, ALONG[1] * c + OUT[1] * s]
  }
  for (let angle = 0.1; angle < Math.PI * 0.93; angle += 0.135) if (!isYard(angle)) pier(ring(angle, 0), inward(angle), 85 + random() * 40)
  for (let w = QUAY + 110; w < -30; w += 90) if (Math.abs(w - CANAL.w) > 40) pier(place(BASIN, w), [-ALONG[0], -ALONG[1]], 85 + random() * 30)
  // Ships being built, on their slipways, with a long roof next to each.
  for (let angle = 1.1; angle < 1.72; angle += 0.088) {
    flat(arc(angle - 0.016, angle + 0.016, 0, 66), hex('#8d7a5c'))
    ship(ring(angle, 58), ring(angle, 14), random() < 0.5)
    house(arc(angle + 0.024, angle + 0.05, 14, 70), { high: 7, roof: 5, wall: hex('#8d7555'), tiles: pick(ROOFS), along: inward(angle) })
  }

  // ---------- The lighthouse ----------

  const light = ring(Math.PI + 0.07, 57)
  flat(circle(light, 44, 24), PAVED)
  box(circle(light, 27, 8), 9, STONE)
  box(circle(light, 19, 8), 24, PALE, 9)
  tower(light, 12, 62, PALE, undefined, 0, 24)
  tower(light, 8, 80, PALE, undefined, 0, 62)
  tower(light, 5.5, 88, GOLD, COPPER, 11, 80)

  // ---------- The entrance and the canal ----------

  const [from, to] = [MOLE.from, MOLE.to]
  flat(area(MOLE.u - MOLE.wide, from, MOLE.u + MOLE.wide, to), SETTS)
  for (let w = from; w < to - 22; w += 14) box(area(MOLE.u - MOLE.wide + 3, w, MOLE.u - MOLE.wide + 8, w + 14), 8, STONE)
  tower(place(MOLE.u, to - 20), 13, 24, PALE, SLATE, 16)
  tower(place(MOLE.u, TIP - 32), 11, 24, PALE, SLATE, 14)
  // The chain, just above the water.
  for (let w = to - 6; w < TIP - 40; w += 6) box(area(MOLE.u - 0.9, w, MOLE.u + 0.9, w + 4.4), 0.6, hex('#4c4a48'))
  for (const [u, side] of [[BASIN + 5, 1], [BASIN + 200, -1]]) {
    for (const way of [-1, 1]) tower(place(u, CANAL.w + way * 19), 4.5, 14, STONE, pick(ROOFS), 7)
    box(area(u + side * 12 - 4, CANAL.w - 17, u + side * 12 + 4, CANAL.w + 17), 6.5, PALE, 4.5)
  }

  // ---------- Ships at anchor, inside and in the bay ----------

  const anchored: Point[] = []
  for (let n = 0; n < 60; n++) {
    const angle = random() * 2 * Math.PI
    const isInside = n < 40
    const away = isInside ? 290 + random() * 240 : 1000 + random() * 420
    const [u, w] = [Math.cos(angle) * away, Math.sin(angle) * away]
    if (isInside ? Math.abs(u) < 45 : w < -200 || u > 500) continue
    const [way, long] = [random() * 2 * Math.PI, 24 + random() ** 2 * 26]
    const [x, y] = place(u, w)
    if (anchored.some((other) => Math.hypot(other[0] - x, other[1] - y) < 75)) continue
    anchored.push([x, y])
    ship([x, y], [x + Math.cos(way) * long, y + Math.sin(way) * long], false)
  }

  function cranes(at: (far: number) => Point, spots: number[], [dx, dy]: Point) {
    for (const spot of spots) {
      const [x, y] = at(spot)
      box(circle([x, y], 3.4, 8), 9, hex('#7d6246'))
      box(strip([x - dx * 2, y - dy * 2], [x + dx * 9, y + dy * 9], 1.4), 14, hex('#6b5238'), 12.5)
    }
  }

}

/** Less crooked near the quay, so the main street ends at the bridge. */
export const straighter = (v: number) => smooth(-SHORE + 20, -SHORE + 260, v)
