// How the Nord build: villages along a road, the river or around a green, whatever stands on its own outside of those, and
// bridges. Dark timber, and steep roofs of thatch, turf and slate.

import type { Builder, CityDrawing } from './city.ts'
import { bump, hex, type Color } from './paint.ts'
import { circle, strip, type Point } from './shapes.ts'

export const TIMBER = ['#8a6a4c', '#7b5d44', '#967655', '#6f5642', '#a08663'].map(hex)
export const ROOFS = ['#8f7d52', '#a08d5e', '#7f744f', '#6e7a4c', '#5f6468', '#6b6f72'].map(hex)
const EARTH = hex('#b29a6e')
const YARD = hex('#a39763')
const FIELDS = ['#bba95f', '#a89d5b', '#93995a', '#c6b472', '#8f8456', '#a3a45e'].map(hex)
const PLANKS = hex('#a08a68')
const POSTS = hex('#5d4a38')
const PITCH = hex('#4d3b30')
const LOGS = ['#a9855c', '#9a774f', '#b8956a'].map(hex)
const GREY = hex('#a29d92')
const NETS = hex('#c9bd9d')

/** A rectangle, `long` along the way it's turned. */
export const block = ([x, y]: Point, [dx, dy]: Point, long: number, deep: number): Point[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): Point => [x + (dx * i * long - dy * j * deep) / 2, y + (dy * i * long + dx * j * deep) / 2])
export const pointAt = ([x, y]: Point, [dx, dy]: Point, along: number, aside: number): Point => [x + dx * along - dy * aside, y + dy * along + dx * aside]

/** How far a place is from the nearest path, and which way that goes there. */
export function toPath(roads: Point[][], [x, y]: Point): { away: number; way: Point; at: Point } {
  let found = { away: Infinity, way: [1, 0] as Point, at: [0, 0] as Point }
  for (const road of roads) {
    for (let i = 1; i < road.length; i++) {
      const [[ax, ay], [bx, by]] = [road[i - 1], road[i]]
      const long = Math.hypot(bx - ax, by - ay)
      if (!long) continue
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long ** 2))
      const at: Point = [ax + (bx - ax) * t, ay + (by - ay) * t]
      const away = Math.hypot(at[0] - x, at[1] - y)
      if (away < found.away) found = { away, way: [(bx - ax) / long, (by - ay) / long], at }
    }
  }
  return found
}

/** Only takes a place that nothing else has yet. */
export function createRoom() {
  const taken: { at: Point; radius: number }[] = []
  return (at: Point, radius: number) => {
    if (taken.some((other) => Math.hypot(other.at[0] - at[0], other.at[1] - at[1]) < other.radius + radius)) return false
    taken.push({ at, radius })
    return true
  }
}

/** A church of wood: roofs on roofs, and a spire. */
function church({ box, house, tower, flat, tree }: Builder, at: Point, way: Point) {
  flat(circle(at, 24, 16), hex('#8f9c5a'))
  for (let n = 0; n < 9; n++) tree([at[0] + Math.cos(n * 0.7) * 24, at[1] + Math.sin(n * 0.7) * 24])
  house(block(at, way, 21, 13), { high: 4, roof: 5, wall: TIMBER[3], tiles: PITCH, along: way })
  house(block(at, way, 16, 8), { high: 9, roof: 6, wall: TIMBER[1], tiles: PITCH, along: way }, 6)
  box(block(at, way, 5, 5), 17, TIMBER[1], 12)
  tower(at, 2.6, 18, TIMBER[1], PITCH, 13, 16)
}

/** A house of wood, on trodden ground. `large`: 0 for most, 1 for the largest. False if there's no room. */
function createHomes({ random, pick, isDry, roads, flat, house }: Builder, free: ReturnType<typeof createRoom>, dry = 12) {
  return (at: Point, turned: Point, large = 0) => {
    const [long, deep] = [9 + random() * 6 + large * 6, 6 + random() * 2 + large * 2]
    const shape = block(at, turned, long, deep)
    if (!isDry(shape, dry) || shape.some((corner) => toPath(roads, corner).away < 6) || !free(at, long * 0.52 + 1)) return false
    flat(block(at, turned, long + 7, deep + 9), YARD, 0.8)
    house(shape, { high: 3 + random() * 1.6 + large, roof: 4.5 + random() * 2, wall: pick(TIMBER), tiles: pick(ROOFS), along: turned, timber: random() < 0.5, chimney: random() < 0.7 })
    return true
  }
}

/** The nearest bank, and which way the water is from there. Null: it's too far, or a stream. */
function bankFrom({ dryAt, inland, half }: Builder, at: Point, wide = 14): { at: Point; out: Point } | null {
  for (let n = 0; n < 12; n++) {
    const dry = dryAt(...at)
    const away = inland(at, 16)
    if (Math.abs(dry) < 2) return dryAt(at[0] - away[0] * wide, at[1] - away[1] * wide) < -wide * 0.5 ? { at, out: [-away[0], -away[1]] } : null
    at = [at[0] - away[0] * dry * 0.9, at[1] - away[1] * dry * 0.9]
    if (Math.max(...at.map(Math.abs)) > half - 30) return null
  }
  return null
}

/** A jetty, with a boat or two. */
function jetty({ random, box, ship }: Builder, { at, out }: { at: Point; out: Point }, long: number) {
  box(strip(pointAt(at, out, -7, 0), pointAt(at, out, long, 0), 2.6), 1.4, PLANKS)
  // Some end in a T.
  if (random() < 0.4) box(strip(pointAt(at, out, long, -6), pointAt(at, out, long, 6), 2.6), 1.4, PLANKS)
  for (const side of [-1, 1]) {
    if (random() < 0.35) continue
    const from = 3 + random() * Math.max(1, long - 12)
    if (long > 22 && random() < 0.3) ship(pointAt(at, out, from - 4, side * 6), pointAt(at, out, from + 13, side * 6), random() < 0.4)
    else box(strip(pointAt(at, out, from, side * 3.2), pointAt(at, out, from + 5 + random() * 2, side * 3.2), 1.9), 0.8, random() < 0.5 ? POSTS : TIMBER[2])
  }
}

/** Logs, stacked to dry. */
function logs({ box, pick, random }: Builder, at: Point, way: Point) {
  const long = 6 + random() * 5
  for (let n = 0; n < 4; n++) box(block(pointAt(at, way, 0, n * 1.5), way, long, 1.2), 1.3 + (n % 2) * 0.8, pick(LOGS))
}
/** What's left where trees were cut. */
function stumps({ random, flat, roads }: Builder, count: number, from: number, to: number) {
  for (let n = 0; n < count; n++) {
    const [angle, far] = [random() * 2 * Math.PI, from + (to - from) * Math.sqrt(random())]
    const at: Point = [Math.cos(angle) * far, Math.sin(angle) * far]
    if (toPath(roads, at).away > 4) flat(circle(at, 0.9 + random() * 0.5, 7), random() < 0.6 ? LOGS[1] : POSTS)
  }
}
/** Nets on poles. */
function nets({ box, isDry }: Builder, at: Point, way: Point) {
  if (!isDry(block(at, way, 12, 9), 1)) return
  for (let n = 0; n < 3; n++) box(block(pointAt(at, way, 0, n * 3.2 - 3), way, 10, 0.6), 1.9, NETS)
}

/** Fields that lie where there's room, turned a bit differently each. */
function fieldsAround({ random, pick, isDry, isCleared, roads, field }: Builder, free: ReturnType<typeof createRoom>, clearing: CityDrawing['clearing'], count: number, from: number, to: number, turned: Point) {
  for (let n = 0, made = 0; n < count * 14 && made < count; n++) {
    const [spin, far] = [random() * 2 * Math.PI, from + random() * (to - from)]
    const spot: Point = [Math.cos(spin) * far, Math.sin(spin) * far]
    const [long, wide] = [30 + random() * 45, 22 + random() * 26]
    const tilt = (random() - 0.5) * 0.5
    const way: Point = [turned[0] * Math.cos(tilt) - turned[1] * Math.sin(tilt), turned[1] * Math.cos(tilt) + turned[0] * Math.sin(tilt)]
    const shape = block(spot, way, long, wide)
    if (shape.some((corner) => toPath(roads, corner).away < 9) || !isDry(shape, 14) || !isCleared(shape, clearing) || !free(spot, Math.hypot(long, wide) * 0.47)) continue
    field(shape, pick(FIELDS))
    made++
  }
}
function treesAround({ random, roads, tree }: Builder, free: ReturnType<typeof createRoom>, count: number, from: number, to: number) {
  for (let n = 0; n < count; n++) {
    const [spin, far] = [random() * 2 * Math.PI, from + random() * (to - from)]
    const spot: Point = [Math.cos(spin) * far, Math.sin(spin) * far]
    if (toPath(roads, spot).away > 8 && free(spot, 4)) tree(spot)
  }
}

/** The lanes of a village, on top of the roads that go there: along the bank, around the green, or off to the side of the road. */
function lanesOf(builder: Builder): Point[][] {
  const { R, layout, random, roads, dryAt, inland } = builder
  if (layout === 'river') {
    const DRY = 36
    const start = bankFrom(builder, [0, 0])
    if (!start) return []
    const first = pointAt(start.at, start.out, -DRY, 0)
    const halves = [-1, 1].map((side) => {
      const lane: Point[] = [first]
      let at = first
      for (let far = 0; far < R * (0.75 + random() * 0.35); far += 12) {
        const away = inland(at, 22)
        const off = Math.max(-6, Math.min(6, DRY - dryAt(...at)))
        at = [at[0] - away[1] * 12 * side + away[0] * off, at[1] + away[0] * 12 * side + away[1] * off]
        lane.push(at)
      }
      return lane
    })
    // From where the road ends, down to it.
    return [[...halves[0].slice(1).reverse(), ...halves[1]], [[0, 0], first]]
  }
  if (layout === 'green') {
    const turn = random() * Math.PI
    const [wide, high] = [34 + R * 0.12, 24 + R * 0.07]
    const at = (angle: number, far = 1): Point => {
      const [x, y] = [Math.cos(angle) * wide * far, Math.sin(angle) * high * far]
      return [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)]
    }
    const ring = Array.from({ length: 21 }, (_, n) => at((n / 20) * 2 * Math.PI))
    const spin = random() * 6
    const out = [0, 1, 2].map((n) => {
      const angle = spin + n * 2.1 + random() * 0.8
      return [at(angle), at(angle + 0.12, 2), at(angle + 0.05, 2.2 + random() * (R / 45))]
    })
    return [ring, ...out]
  }
  // A small village is just the houses on its road.
  const { way } = toPath(roads, [0, 0])
  return Array.from({ length: Math.max(0, Math.round((R - 190) / 60)) }, (_, n) => {
    const side = n % 2 ? -1 : 1
    const from = toPath(roads, pointAt([0, 0], way, (n - 1) * 95 + random() * 40, 0)).at
    const lean = (random() - 0.5) * 0.8
    const long = R * (0.35 + random() * 0.3)
    return [from, pointAt(from, way, lean * long * 0.4, side * long * 0.5), pointAt(from, way, lean * long, side * long)]
  })
}

export function buildVillage(village: Builder) {
  const { R, key, layout, random, pick, dryAt, isDry, isCleared, flat, field, box, house, tree } = village
  const free = createRoom()
  const lanes = lanesOf(village)
  for (const lane of lanes) for (let n = 1; n < lane.length; n++) flat(strip(lane[n - 1], lane[n], 3.4), EARTH, 0.9)
  const roads = [...village.roads, ...lanes]
  const builder = { ...village, roads }
  const home = createHomes(builder, free)
  const main = toPath(layout === 'river' && lanes.length ? [lanes[0]] : roads, [0, 0])
  const [way, side] = [main.way, random() < 0.5 ? -1 : 1]
  const isLarge = R > 240

  // On the green, or a bit off the road: a church in larger villages, a well, and a hall with a market in the largest.
  const middle: Point = layout === 'river' ? pointAt(main.at, village.inland(main.at, 20), 62, 34) : [0, 0]
  const holy = layout === 'green' ? middle : pointAt(middle, way, 6, side * 46)
  const green = layout === 'green' ? pointAt(middle, way, 16, 4) : pointAt(middle, way, 0, layout === 'river' ? 0 : -side * 24)
  if (isLarge && isDry(circle(holy, 24), 8) && free(holy, 27)) church(builder, holy, way)
  if (R > 400) {
    const market = pointAt([0, 0], way, 72, -side * 40)
    if (isDry(circle(market, 30), 8) && free(market, 32)) {
      flat(block(market, way, 58, 44), hex('#b8a883'), 0.95)
      house(block(pointAt(market, way, 0, -side * 13), way, 38, 11), { high: 5, roof: 9, wall: TIMBER[1], tiles: ROOFS[2], along: way, timber: true, chimney: true })
      for (let n = 0; n < 9; n++) box(block(pointAt(market, way, (n % 5) * 9 - 18, side * (3 + Math.floor(n / 5) * 8)), way, 4.5, 3), 2.4, pick([hex('#b3563f'), hex('#d9cfae'), hex('#5b7a8c'), hex('#c29a45')]))
    }
  }
  if (free(green, 13)) {
    flat(circle(green, 13, 14), hex('#94a35c'))
    box(circle(green, 1.7, 8), 1.2, hex('#a9a39a'))
    tree(pointAt(green, way, 8, 3), 5)
  }

  // Along the road and the lanes on both sides, closer together towards the middle.
  const packed = 0.55 + random() * 0.35
  for (const road of roads) {
    for (let n = 1; n < road.length; n++) {
      const [from, to] = [road[n - 1], road[n]]
      const long = Math.hypot(to[0] - from[0], to[1] - from[1])
      if (long < 0.01) continue
      const turned: Point = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
      for (let at = random() * 12; at < long; at += 13 + random() * 9) {
        for (const aside of [-1, 1]) {
          for (const row of [15, 37, 60]) {
            const spot = pointAt(from, turned, at + random() * 6, aside * (row + random() * 8))
            const out = Math.hypot(...spot) / R
            // A road goes on, but its village doesn't.
            if (out > 1 || random() < out * packed + (row > 20 ? 0.32 : 0) + (row > 50 ? 0.3 : 0)) continue
            // Some stand with their short side to the road.
            home(spot, random() < 0.35 ? [-turned[1], turned[0]] : turned, random() < 0.12 ? 1 : 0)
          }
        }
      }
    }
  }

  // Jetties and nets all along the river, or a few if there's just some water near.
  if (layout === 'river' && lanes.length) {
    let last = -Infinity
    lanes[0].forEach((spot, n) => {
      if ((n - last) * 12 < 26 + random() * 40) return
      const bank = bankFrom(builder, spot)
      if (!bank || Math.hypot(...bank.at) > R) return
      last = n
      jetty(builder, bank, 12 + random() * 20)
      if (random() < 0.5) nets(builder, pointAt(bank.at, bank.out, -13, 14), [-bank.out[1], bank.out[0]])
    })
  } else {
    const piers: Point[] = []
    for (let n = 0; n < 24; n++) {
      const angle = (n / 24) * 2 * Math.PI
      const spot: Point = [Math.cos(angle) * R * 0.8, Math.sin(angle) * R * 0.8]
      const bank = dryAt(...spot) < R * 0.4 ? bankFrom(builder, spot) : null
      if (!bank || piers.some((pier) => Math.hypot(pier[0] - bank.at[0], pier[1] - bank.at[1]) < 70)) continue
      piers.push(bank.at)
      jetty(builder, bank, 10 + random() * 12)
    }
  }

  const clearing = { key, size: R * (layout === 'green' ? 1.4 : 1.55), along: way, square: false }
  // Fields around it, in strips that go away from the road. In the woods there are few, and timber instead.
  if (layout === 'green') {
    fieldsAround(builder, free, clearing, 7, R * 0.7, R * 1.35, way)
    for (let n = 0; n < 9; n++) {
      const angle = random() * 2 * Math.PI
      const spot: Point = [Math.cos(angle) * R * (0.6 + random() * 0.6), Math.sin(angle) * R * (0.6 + random() * 0.6)]
      if (toPath(roads, spot).away > 12 && isDry(circle(spot, 9), 5) && free(spot, 10)) logs(builder, spot, way)
    }
    stumps(builder, 130, R * 0.85, R * 1.45)
  } else {
    const [across, deep] = [Math.ceil((R * 1.75) / 74), Math.ceil((R * 1.75) / 92)]
    for (let i = -across; i <= across; i++) {
      for (let j = -deep; j <= deep; j++) {
        const spot = pointAt([0, 0], way, i * 74 + random() * 10, j * 92 + random() * 12)
        const near = toPath(roads, spot).away
        const out = Math.hypot(...spot) / R
        if (near < 66 || out > 1.75 || bump(i / 3 + key, j / 2.2, 1.5) < out * 0.6 - 0.62) continue
        const shape = block(spot, way, 66 + random() * 5, 84 + random() * 5)
        if (!isDry(shape, 18) || !isCleared(shape, clearing) || !free(spot, 34)) continue
        const [first, second]: Color[] = [pick(FIELDS), pick(FIELDS)]
        field(block(pointAt(spot, way, -17, 0), way, 31, 84), first)
        field(block(pointAt(spot, way, 17, 0), way, 31, 84), second)
      }
    }
  }
  treesAround(builder, free, Math.round(R / 4), 20, R * 1.2)
  return clearing
}

/** One farm: anything from a hut with a field to a yard with barns all around it. */
export function buildFarm(builder: Builder) {
  const { R, key, random, pick, isDry, roads, flat, house, tree } = builder
  const angle = random() * Math.PI
  const turned: Point = [Math.cos(angle), Math.sin(angle)]
  const across: Point = [-turned[1], turned[0]]
  const free = createRoom()
  const large = Math.min(1, Math.max(0, (R - 45) / 100))
  const yard = 9 + large * 9
  flat(circle([0, 0], yard + 5, 14), YARD, 0.85)
  const build = (x: number, y: number, way: Point, long: number, deep: number, isHome = false) => {
    const shape = block(pointAt([0, 0], turned, x, y), way, long, deep)
    if (isDry(shape, 8)) house(shape, { high: 3 + random() * (isHome ? 2 : 1), roof: 4.5 + random() * 2, wall: pick(TIMBER), tiles: pick(ROOFS), along: way, chimney: isHome, timber: isHome && random() < 0.5 })
  }
  build(0, -yard, turned, 10 + large * 9 + random() * 4, 6 + large * 2, true)
  const kind = random()
  if (large > 0.45) {
    // Around a yard.
    build(-yard - 3, 1, across, 11 + random() * 8, 7)
    build(yard + 3, 2, across, 9 + random() * 7, 6.5)
    if (kind < 0.6) build(0, yard + 2, turned, 14 + random() * 8, 7.5)
  } else if (kind < 0.4) {
    build(15 + random() * 5, -yard + 2, across, 8 + random() * 4, 6)
  } else if (kind < 0.75) {
    build(-4, yard, turned, 8 + random() * 4, 5.5)
    if (random() < 0.5) build(14, 2, across, 6, 4.5)
  }
  free([0, 0], yard + 14)
  // An orchard, in rows.
  if (random() < 0.4) {
    const spot = pointAt([0, 0], turned, (random() < 0.5 ? -1 : 1) * (yard + 32), 6)
    if (toPath(roads, spot).away > 24 && isDry(circle(spot, 20), 6) && free(spot, 21)) {
      const [rows, each] = [2 + Math.floor(random() * 2), 3 + Math.floor(random() * 3)]
      for (let i = 0; i < rows; i++) for (let j = 0; j < each; j++) tree(pointAt(spot, turned, (i - (rows - 1) / 2) * 8, (j - (each - 1) / 2) * 7.5), 2.5)
    }
  }
  const clearing = { key, size: R * 1.45, along: turned, square: false, long: 0.7 + random() * 1.5 }
  fieldsAround(builder, free, clearing, 1 + Math.round(large * 13 + random() * 4), yard + 26, R * 1.7, turned)
  treesAround(builder, free, 3 + Math.floor(random() * 9), 18, R)
  return clearing
}

/** A few houses together, on the water or not. */
export function buildHamlet(builder: Builder) {
  const { R, key, random, roads, flat, box, dryAt } = builder
  const free = createRoom()
  const home = createHomes(builder, free, 8)
  const { away, way } = toPath(roads, [0, 0])
  const angle = random() * Math.PI
  const turned: Point = away < 200 ? way : [Math.cos(angle), Math.sin(angle)]
  // Its yard, with a well.
  flat(circle([0, 0], 11, 12), YARD, 0.8)
  box(circle([4, -5], 1.5, 8), 1.2, GREY)
  free([4, -5], 4)
  const wanted = 4 + Math.round((R - 90) / 12) + Math.floor(random() * 3)
  for (let n = 0, made = 0; n < 90 && made < wanted; n++) {
    const [spin, far] = [random() * 2 * Math.PI, 14 + random() * (14 + n * 0.6)]
    const tilt = (random() - 0.5) * 0.7 + (random() < 0.4 ? Math.PI / 2 : 0)
    const facing: Point = [turned[0] * Math.cos(tilt) - turned[1] * Math.sin(tilt), turned[1] * Math.cos(tilt) + turned[0] * Math.sin(tilt)]
    if (home([Math.cos(spin) * far * 1.4, Math.sin(spin) * far], facing, made ? 0 : 1)) made++
  }
  const bank = dryAt(0, 0) < R ? bankFrom(builder, [0, 0]) : null
  if (bank) {
    jetty(builder, bank, 10 + random() * 14)
    if (random() < 0.6) nets(builder, pointAt(bank.at, bank.out, -12, 16), [-bank.out[1], bank.out[0]])
  }
  const clearing = { key, size: R * 1.45, along: turned, square: false, long: 0.8 + random() }
  fieldsAround(builder, free, clearing, 3 + Math.floor(random() * 8), 75, R * 1.6, turned)
  treesAround(builder, free, 14, 24, R)
  return clearing
}

/** Huts of people who live off the river: with jetties, nets, and hardly a field. */
export function buildFishers(builder: Builder) {
  const { R, key, random, inland } = builder
  const free = createRoom()
  const home = createHomes(builder, free, 5)
  const away = inland([0, 0], 20)
  const along: Point = [-away[1], away[0]]
  const huts = 2 + Math.floor((R - 50) / 14 + random() * 2)
  let at = -R * 0.35
  for (let n = 0; n < huts && at < R * 0.8; n++) {
    // Not in a row: some stand further up the bank.
    const spot = pointAt([0, 0], along, at, -random() * 26)
    home(spot, random() < 0.6 ? away : along)
    if (random() < 0.7) {
      const bank = bankFrom(builder, pointAt([0, 0], along, at + 4, 0))
      if (bank && free(bank.at, 9)) jetty(builder, bank, 9 + random() * 13)
    }
    if (random() < 0.5) nets(builder, pointAt([0, 0], along, at + 11, 26), along)
    at += 17 + random() * 20
  }
  const clearing = { key, size: R * 1.25, along, square: false, long: 1.2 + random() * 0.6 }
  if (random() < 0.4) fieldsAround(builder, free, clearing, 1, 50, R, along)
  treesAround(builder, free, 9, 24, R)
  return clearing
}

/** A mill of stone with its wheel in the water, and the miller's own house and fields. */
export function buildMill(builder: Builder) {
  const { R, key, random, inland, house, box, flat } = builder
  const free = createRoom()
  const home = createHomes(builder, free, 8)
  const away = inland([0, 0], 20)
  const along: Point = [-away[1], away[0]]
  const bank = bankFrom(builder, [0, 0], 4) ?? { at: pointAt([0, 0], away, -28, 0), out: [-away[0], -away[1]] as Point }
  const mill = pointAt(bank.at, bank.out, -8, 0)
  flat(circle(pointAt(bank.at, bank.out, -16, 0), 15, 12), YARD, 0.85)
  house(block(mill, along, 14, 9), { high: 7.5, roof: 6, wall: GREY, tiles: ROOFS[4], along, chimney: true }, 0)
  // The wheel, seen from its side, on a frame in the stream.
  box(strip(pointAt(bank.at, bank.out, -1.5, -4.5), pointAt(bank.at, bank.out, -1.5, 4.5), 1.6), 6.5, POSTS)
  box(strip(pointAt(bank.at, bank.out, 0.4, -6), pointAt(bank.at, bank.out, 0.4, 6), 0.5), 1, PLANKS)
  free(mill, 13)
  home(pointAt(mill, bank.out, -27, 12), along, 1)
  if (random() < 0.6) home(pointAt(mill, bank.out, -24, -15), away)
  const clearing = { key, size: R * 1.3, along, square: false }
  fieldsAround(builder, free, clearing, 2 + Math.floor(random() * 4), 55, R * 1.25, along)
  treesAround(builder, free, 10, 25, R)
  return clearing
}

/** Cabins in the woods, of people who hunt or cut trees. */
export function buildLodge(builder: Builder) {
  const { R, key, random, flat, tree } = builder
  const free = createRoom()
  const home = createHomes(builder, free)
  const angle = random() * Math.PI
  const turned: Point = [Math.cos(angle), Math.sin(angle)]
  flat(circle([0, 0], 10, 11), YARD, 0.7)
  home([0, -8], turned)
  if (random() < 0.6) home(pointAt([0, -8], turned, 19, 6), [-turned[1], turned[0]])
  const cuts = random() < 0.65
  for (let n = 0; n < (cuts ? 4 : 1); n++) {
    const spin = random() * 2 * Math.PI
    const spot: Point = [Math.cos(spin) * (16 + random() * 14), Math.sin(spin) * (16 + random() * 14)]
    if (free(spot, 7)) logs(builder, spot, turned)
  }
  if (cuts) stumps(builder, 45, 22, R * 1.05)
  for (let n = 0; n < 7; n++) {
    const spin = random() * 2 * Math.PI
    const spot: Point = [Math.cos(spin) * R * 0.75, Math.sin(spin) * R * 0.75]
    if (free(spot, 4)) tree(spot)
  }
  return { key, size: R * (1.1 + random() * 0.3), along: turned, square: false }
}

/** A bridge of stone, on piers. Long ones have a gatehouse at both ends. */
export function buildStoneBridge({ key, wide = 7.5, roads: [[from, to]], shade, box, tower }: Builder) {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const way: Point = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
  const [WIDE, HIGH] = [wide + 0.5, long > 150 ? 8 : 5]
  shade(strip(from, to, WIDE), HIGH)
  const count = Math.max(1, Math.round(long / 24))
  // Piers with a point against the stream, wider than the bridge.
  for (let n = 0; n < count; n++) box(block(pointAt(from, way, ((n + 0.5) / count) * long, 0), way, 5, WIDE + 5), HIGH - 2, hex('#918c80'))
  box(strip(from, to, WIDE), HIGH, hex('#aaa598'), HIGH - 2.4)
  for (const aside of [-1, 1]) box(strip(pointAt(from, way, 0, (aside * WIDE) / 2), pointAt(to, way, 0, (aside * WIDE) / 2), 0.9), HIGH + 1.2, hex('#c0bbad'), HIGH)
  if (long > 150) {
    for (const end of [3, long - 3]) for (const aside of [-1, 1]) tower(pointAt(from, way, end, aside * (WIDE / 2 + 3)), 3.2, 14, GREY, ROOFS[4], 7)
  }
  return { key, size: 1, along: way, square: false }
}

/** A bridge of wood on posts, from one end of its path to the other. Long ones have towers at both ends. */
export function buildBridge({ key, roads: [[from, to]], shade, box, tower }: Builder) {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const way: Point = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
  const [WIDE, HIGH] = [long > 150 ? 7 : 5, long > 150 ? 7 : 4]
  shade(strip(from, to, WIDE), HIGH)
  for (let at = 9; at < long - 6; at += 13) box(block(pointAt(from, way, at, 0), way, 1.8, WIDE + 1.5), HIGH - 1.2, POSTS)
  box(strip(from, to, WIDE), HIGH, PLANKS, HIGH - 1.2)
  for (const aside of [-1, 1]) box(strip(pointAt(from, way, 0, (aside * WIDE) / 2), pointAt(to, way, 0, (aside * WIDE) / 2), 0.5), HIGH + 1.2, TIMBER[0], HIGH)
  if (long > 150) {
    for (const end of [4, long - 4]) for (const aside of [-1, 1]) tower(pointAt(from, way, end, aside * (WIDE / 2 + 3)), 2.8, 13, TIMBER[1], ROOFS[4], 7)
  }
  return { key, size: 1, along: way, square: false }
}
