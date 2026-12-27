// All the water on the land, as one whole. Every place drains into the one next to it that's on the way down, until the sea:
// that makes a tree, so nothing can run in a circle, split up or cross something else. Then each river gets a water level
// that only goes down, a course with bends where the land is flat, and falls where it's steep. The land is shaped around
// that afterwards (`carved`), so a river is always the lowest place of its own valley.

import { bump } from './paint.ts'
import { linesAt, Queue, type Point } from './terrain.ts'

export interface RiverPoint {
  x: number
  y: number
  /** Half its width, in the map's pixels. */
  half: number
  /** How high the water is, in the map's own units: 0 at the sea. */
  level: number
}
/** From where it begins to where it ends. */
export interface River {
  points: RiverPoint[]
  /** From the generator's map, or one of the small ones we added. */
  isMain: boolean
  /** What it runs into. */
  into: 'sea' | 'lake' | 'river'
  /** An arm of a delta: it begins at another river, and has part of that one's water. */
  isArm?: boolean
}
export interface Fall {
  x: number
  y: number
  half: number
  /** Which way the water goes: 1 long, to the east and to the south. */
  east: number
  south: number
  /** In metres. */
  drop: number
}

export interface Basin {
  /** Of the grid all of this is worked out on, which has `finer` cells for each pixel of the map, along each side. */
  width: number
  height: number
  finer: number
  /** How high each cell is: 0 at the sea. */
  up: Float32Array
  /** How much rain runs off it. */
  rain: Float32Array
  isSea: Uint8Array
  /** Which of the map's own lakes it's in, from 1. */
  lakeOf: Uint8Array
  /** The map's own rivers, from where they begin to the sea: x, y and half the width. The most important ones first. */
  courses: [number, number, number][][]
  /** From how much rain a river is large enough to draw. */
  enoughAt: (x: number, y: number) => number
  /** Whether there can be a lake here. */
  lakeAt: (x: number, y: number) => boolean
  /** How much higher the land is for the small rivers, so they stay away. */
  avoid: (x: number, y: number) => number
  /** The deepest gorge one of the map's rivers may have, in metres. If it takes more than that to get through, it begins behind it. */
  gorgeAt: (x: number, y: number) => number
  /** How much a river can bend here, from 0 to 1. */
  freeAt: (x: number, y: number) => number
  /** How many metres a river has to come down within a few kilometres for a waterfall. */
  fallFrom: (x: number, y: number) => number
}

export const metresOf = (up: number) => Math.max(1, up + 2) ** 2

/**
 * Half the width of a river, for the rain that comes past. A hundred times the water is twenty times as wide: the rest of it
 * makes a river deeper and faster. Wider than real ones, or nobody would see them on a globe.
 */
export const halfOf = (water: number) => THIN * (Math.max(5, water) / 75) ** WIDER
const [WIDER, THIN] = [0.65, 0.03]
/** How much water a river has, for half its width. */
export const waterOf = (half: number) => 75 * (half / THIN) ** (1 / WIDER)
/** How deep a lake is at least, and how large: in pixels of the map. */
const DEEP = 0.5
const [SMALLEST, LARGEST] = [3, 260]

export function drain(basin: Basin): { rivers: River[]; lakes: Point[][]; falls: Fall[] } {
  const { width, height, finer, up, rain, isSea, lakeOf, lakeAt } = basin
  const total = width * height
  const into = new Int32Array(total).fill(-1)
  const around = (i: number): number[] => {
    const [x, y] = [i % width, Math.floor(i / width)]
    const found: number[] = []
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && y + dy >= 0 && y + dy < height) found.push((y + dy) * width + ((x + dx + width) % width))
    return found
  }

  // ---------- The map's own rivers and lakes ----------

  // The surface of a lake is flat, and no higher than the lowest place on its shore.
  const surface = new Map<number, number>()
  for (let i = 0; i < total; i++) {
    if (!lakeOf[i]) continue
    for (const j of around(i)) if (!lakeOf[j] && !isSea[j]) surface.set(lakeOf[i], Math.min(surface.get(lakeOf[i]) ?? Infinity, Math.max(0.4, up[j])))
  }
  // Nor higher than the land along a river that runs into it.
  for (const course of basin.courses) {
    const cells = course.map(([x, y]) => Math.min(height - 1, Math.max(0, Math.round(y * finer))) * width + ((Math.round(x * finer) + width) % width))
    cells.forEach((i, n) => {
      if (!lakeOf[i] || !n || lakeOf[cells[n - 1]]) return
      for (const j of cells.slice(Math.max(0, n - 150), n)) if (!isSea[j] && !lakeOf[j]) surface.set(lakeOf[i], Math.min(surface.get(lakeOf[i])!, Math.max(0.4, up[j])))
    })
  }
  for (let i = 0; i < total; i++) if (lakeOf[i]) up[i] = surface.get(lakeOf[i]) ?? 0.4

  const level = Float32Array.from(up, (h, i) => (isSea[i] ? 0 : Math.max(0.02, h)))
  /** Which of the map's rivers a cell is part of, from 1, and where exactly that one is there. */
  const riverOf = new Uint16Array(total)
  const spots = new Map<number, [number, number, number]>()
  const outlets = new Map<number, number>()
  const chains: number[][] = []
  for (const course of basin.courses) {
    for (const cells of stretches(course)) lay(cells)
  }
  /** The cells a course goes through, without loops. One that goes through a lake is a river before it and another one after. */
  function stretches(course: [number, number, number][]): number[][] {
    let cells: number[] = []
    const seen = new Map<number, number>()
    for (let n = 1; n < course.length; n++) {
      const [[ax, ay, aw], [bx, by, bw]] = [course[n - 1], course[n]]
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * finer * 4) + 1
      for (let k = 0; k <= steps; k++) {
        const [x, y, half] = [ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps, aw + ((bw - aw) * k) / steps]
        const i = Math.min(height - 1, Math.max(0, Math.round(y * finer))) * width + ((Math.round(x * finer) + width) % width)
        if (cells[cells.length - 1] === i) continue
        const before = seen.get(i)
        if (before !== undefined) {
          for (const j of cells.slice(before + 1)) seen.delete(j)
          cells = cells.slice(0, before + 1)
          continue
        }
        seen.set(i, cells.length)
        cells.push(i)
        if (!riverOf[i]) spots.set(i, [x, y, half])
      }
    }
    const parts: number[][] = []
    let part: number[] = []
    for (let n = 0; n < cells.length; n++) {
      const i = cells[n]
      if (isSea[i]) {
        // Everything it does at sea doesn't count.
        if (!part.length) continue
        part.push(i)
        break
      }
      part.push(i)
      if (!lakeOf[i]) continue
      if (part.length > 1) parts.push(part)
      while (n + 1 < cells.length && lakeOf[cells[n + 1]] === lakeOf[i]) n++
      part = [cells[n]]
    }
    if (part.length > 1) parts.push(part)
    return parts
  }
  /** Puts one of the map's rivers down, if it makes sense there. */
  function lay(cells: number[]) {
    // Not right next to another one: then it begins further on, and ends there.
    const touches = (i: number) => (riverOf[i] ? i : around(i).find((j) => riverOf[j]))
    let from = 0
    if (lakeOf[cells[0]]) {
      // A lake has one way out.
      if (outlets.has(lakeOf[cells[0]])) from = 5 * finer
    }
    while (from < cells.length && touches(cells[from]) !== undefined) from++
    let path: number[] = []
    let ending = -1
    for (const i of cells.slice(from)) {
      const other = path.length ? touches(i) : undefined
      path.push(i)
      if (isSea[i] || (path.length > 1 && lakeOf[i])) {
        ending = i
        break
      }
      if (other !== undefined) {
        if (other !== i) path.push(other)
        ending = other
        break
      }
    }
    if (ending < 0 && path.length) {
      // It just stops, or right before the coast.
      const last = path[path.length - 1]
      const near = around(last).find((j) => isSea[j] || riverOf[j] || (lakeOf[j] && !path.includes(j)))
      if (near === undefined) return
      path.push(near)
    }
    // Where it would have to cut too deep, it begins on the other side of that.
    let start = 0
    let low = Infinity
    for (let n = 0; n < path.length - 1; n++) {
      low = Math.min(low, up[path[n]])
      if (metresOf(up[path[n]]) - metresOf(low) <= basin.gorgeAt((path[n] % width) / finer, Math.floor(path[n] / width) / finer) || lakeOf[path[n]]) continue
      start = n
      low = up[path[n]]
    }
    if (start) {
      // From the top of what's in the way.
      while (start + 1 < path.length && up[path[start + 1]] > up[path[start]]) start++
      path = path.slice(start + 1)
    }
    if (path.length < 3 * finer) return
    const id = chains.length + 1
    path.forEach((i, n) => {
      if (n === path.length - 1) return
      into[i] = path[n + 1]
      if (!lakeOf[i]) riverOf[i] = id
    })
    if (lakeOf[path[0]]) outlets.set(lakeOf[path[0]], path[0])
    chains.push(path)
  }
  // All of a lake goes to where it runs out.
  const isLaid = Uint8Array.from(riverOf, (id, i) => (id || isSea[i] ? 1 : 0))
  for (const [lake, out] of outlets) {
    isLaid[out] = 1
    for (let front = [out]; front.length; ) {
      const next: number[] = []
      for (const i of front) {
        for (const j of around(i)) {
          if (lakeOf[j] !== lake || isLaid[j]) continue
          isLaid[j] = 1
          into[j] = i
          next.push(j)
        }
      }
      front = next
    }
  }
  /** Water only goes down. `cells`: every one of them before the one it runs into. `cuts`: whether there's enough water to cut into what's further down. */
  function settle(cells: number[], fixed: (i: number) => boolean, cuts: (i: number) => boolean) {
    for (const i of cells) if (into[i] >= 0 && !fixed(into[i]) && cuts(i)) level[into[i]] = Math.min(level[into[i]], level[i])
    for (let n = cells.length - 1; n >= 0; n--) if (into[cells[n]] >= 0) level[cells[n]] = Math.max(level[cells[n]], level[into[cells[n]]])
  }
  const steps = new Map<number, number>()
  const laid: number[] = []
  const stepsFrom = (i: number): number => {
    const path: number[] = []
    let at = i
    while (at >= 0 && !steps.has(at)) {
      path.push(at)
      steps.set(at, -1)
      at = into[at]
    }
    let n = at >= 0 ? steps.get(at)! : -1
    for (const j of path.reverse()) steps.set(j, ++n)
    return n
  }
  for (let i = 0; i < total; i++) if (isLaid[i] && !isSea[i]) laid.push(i)
  laid.forEach(stepsFrom)
  laid.sort((a, b) => steps.get(b)! - steps.get(a)!)
  // A river is no higher than the land right next to it.
  for (const i of laid) {
    if (lakeOf[i]) continue
    const [x, y] = [i % width, Math.floor(i / width)]
    for (let dy = -finer; dy <= finer; dy++) {
      for (let dx = -finer; dx <= finer; dx++) {
        const j = Math.min(height - 1, Math.max(0, y + dy)) * width + ((x + dx + width) % width)
        if (!isSea[j] && !lakeOf[j]) level[i] = Math.min(level[i], Math.max(0.02, up[j]))
      }
    }
  }
  settle(laid, (i) => lakeOf[i] > 0 || isSea[i] > 0, () => true)

  // ---------- Everything else ----------

  for (let i = 0; i < total; i++) if (!isLaid[i] && !lakeOf[i]) up[i] += basin.avoid((i % width) / finer, Math.floor(i / width) / finer)

  // Going up from there, the lowest place first, every cell drains into the one it was reached from.
  const [stands, order] = [new Float32Array(total), [] as number[]]
  const seen = Uint8Array.from(isLaid)
  const queue = new Queue()
  for (let i = 0; i < total; i++) {
    if (!seen[i]) continue
    stands[i] = level[i]
    // Only from the edges: the rest of the sea has nothing next to it.
    if (around(i).some((j) => !seen[j])) queue.add(i, level[i])
  }
  while (queue.size) {
    const i = queue.take()
    if (!isLaid[i]) order.push(i)
    const [x, y] = [i % width, Math.floor(i / width)]
    // The straight ones first, so the water takes the steepest way down.
    const next = around(i).filter((j) => !seen[j])
    for (const j of next) {
      seen[j] = 1
      into[j] = i
      stands[j] = Math.max(up[j], stands[i])
      // Not in straight lines where it's flat.
      queue.add(j, stands[j] + (bump((x + (j % width)) * 0.305 * (2 / finer), (y + Math.floor(j / width)) * 0.305 * (2 / finer), 5.5) + 1) * 0.3)
    }
  }
  // On a slope the water takes the steepest way. That's always to somewhere that was reached earlier.
  const reached = new Int32Array(total).fill(-1)
  order.forEach((i, n) => (reached[i] = n))
  for (const i of order) {
    if (stands[i] > up[i] + 1e-4) continue
    let steepest = 0
    for (const j of around(i)) {
      if (reached[j] >= reached[i] || (reached[j] < 0 && !isLaid[j])) continue
      const straight = j % width === i % width || Math.floor(j / width) === Math.floor(i / width)
      const down = (stands[i] - stands[j]) / (straight ? 1 : Math.SQRT2)
      if (down > steepest) [steepest, into[i]] = [down, j]
    }
  }

  // Lakes: where the water stands, when that's deep and large enough.
  const depth = new Float32Array(total)
  const isLake = Uint8Array.from(lakeOf, (lake) => (lake ? 1 : 0))
  const checked = new Uint8Array(total)
  const ways: number[] = []
  for (const i of order) {
    if (checked[i] || stands[i] - up[i] < 1e-3) continue
    // The whole hollow. Only what's deep enough is drawn as a lake.
    const lake = [i]
    checked[i] = 1
    for (let n = 0; n < lake.length; n++) {
      for (const j of around(lake[n])) {
        if (checked[j] || isLaid[j] || stands[j] - up[j] < 1e-3 || Math.abs(stands[j] - stands[i]) > 1e-3) continue
        checked[j] = 1
        lake.push(j)
      }
    }
    const deep = lake.filter((j) => stands[j] - up[j] >= DEEP)
    const middle = deep[deep.length >> 1]
    const size = deep.length / finer ** 2
    if (size < SMALLEST || size > LARGEST || !lakeAt((middle % width) / finer, Math.floor(middle / width) / finer)) continue
    // There's land between it and a lake that stands higher or lower.
    const banks = new Set(deep.filter((j) => around(j).some((k) => lakeOf[k] || (depth[k] && Math.abs(stands[k] - stands[j]) > 1e-3) || around(k).some((l) => depth[l] && Math.abs(stands[l] - stands[j]) > 1e-3))))
    for (const j of deep) if (!banks.has(j)) depth[j] = stands[j] - up[j]
    for (const j of lake) {
      isLake[j] = 1
      level[j] = stands[j]
    }
    // It has one way out: where the water got to it first, since from there it's down all the way.
    const out = lake.reduce((first, j) => (reached[j] < reached[first] ? j : first))
    // The parts of it that are drawn have one way out too: where the water gets to them first. All of such a part goes
    // there, before anything around it gets a chance to lead the water somewhere else.
    const inIt = new Set(lake)
    inIt.delete(out)
    const wholePart = (from: number): number[] => {
      const part = [from]
      if (!depth[from]) return part
      ways.push(from)
      for (let n = 0; n < part.length; n++) {
        for (const j of around(part[n])) {
          if (!depth[j] || !inIt.delete(j)) continue
          into[j] = part[n]
          part.push(j)
        }
      }
      return part
    }
    for (let front = wholePart(out); front.length; ) {
      const next: number[] = []
      for (const at of front) {
        for (const j of around(at)) {
          if (!inIt.delete(j)) continue
          into[j] = at
          next.push(...wholePart(j))
        }
      }
      front = next
    }
  }

  // From the top down: every cell after all that run into it.
  const comes = new Uint8Array(total)
  for (const i of order) if (into[i] >= 0 && !isLaid[into[i]]) comes[into[i]]++
  const downward = order.filter((i) => !comes[i])
  for (let n = 0; n < downward.length; n++) {
    const next = into[downward[n]]
    if (next >= 0 && !isLaid[next] && !--comes[next]) downward.push(next)
  }
  // How much comes past.
  const flow = Float32Array.from(rain)
  for (const i of [...downward, ...laid]) if (into[i] >= 0) flow[into[i]] += flow[i]

  const enough = (i: number) => basin.enoughAt((i % width) / finer, Math.floor(i / width) / finer)
  // What runs out of a lake is always a river, however small.
  const mustShow = new Uint8Array(total)
  for (const way of ways) for (let at = way; at >= 0 && !isLaid[at] && !mustShow[at]; at = into[at]) mustShow[at] = 1
  const lakes = linesAt(depth, width, height, DEEP * 0.8)
    .filter((line) => line.length > 8)
    .map((line) => rounder(line).map(([x, y]): Point => [x / finer, y / finer]))
  settle([...downward, ...laid], (i) => isLake[i] > 0 || isSea[i] > 0, (i) => riverOf[i] > 0 || flow[i] >= enough(i) || mustShow[i] > 0)

  // ---------- Their courses ----------

  // Down from where they begin, the largest first, until they get to one that's there already.
  const has = (i: number) => (flow[i] >= enough(i) || mustShow[i] > 0) && !isLaid[i]
  const isFed = new Uint8Array(total)
  for (const i of order) if (has(i) && into[i] >= 0) isFed[into[i]] = 1
  // No springs right next to a lake: that looks like a second way out of it.
  const byLake = new Uint8Array(total)
  let rim: number[] = []
  for (let i = 0; i < total; i++) if (depth[i] || lakeOf[i]) rim.push(i)
  for (let n = 0; n < 2 * finer; n++) {
    rim = rim.flatMap((i) => around(i)).filter((j) => !byLake[j] && !depth[j] && !lakeOf[j] && (byLake[j] = 1))
  }
  const heads: [number, number][] = []
  for (const i of order) {
    if (!has(i) || isFed[i]) continue
    let n = 0
    for (let at = i; at >= 0 && !isLaid[at]; at = into[at]) n++
    heads.push([i, n])
  }
  heads.sort((a, b) => b[1] - a[1])
  const across = (y: number) => Math.max(0.05, Math.cos(Math.PI / 2 - (y / (height / finer)) * Math.PI))
  const rivers: River[] = []
  const falls: Fall[] = []
  const net = createNet()
  /** Which river a cell is in, and at which of its points. */
  const placed = new Map<number, [number, number]>()
  for (const path of chains) {
    draw(path, path.map((i): RiverPoint => {
      const [x, y] = spots.get(i)!
      return { x, y, half: halfOf(flow[i]), level: level[i] }
    }), true)
  }
  for (let id = rivers.length - 1; id >= 0; id--) delta(id)
  for (const [head] of heads) {
    const path = [head]
    for (let at = head; !isLaid[at] && !placed.has(at) && into[at] >= 0; ) path.push((at = into[at]))
    while (path.length && byLake[path[0]] && !mustShow[path[0]]) path.shift()
    if (path.length < (mustShow[path[0]] ? 2 : 4 * finer)) continue
    // Around the map's edge: that would be a line all the way across.
    if (path.some((i, n) => n > 0 && Math.abs((i % width) - (path[n - 1] % width)) > 5)) continue
    let points = path.map((i, n): RiverPoint => {
      const [x, y] = [(i % width) / finer, Math.floor(i / width) / finer]
      return { x, y, half: halfOf(flow[isLaid[i] && n ? path[n - 1] : i]) * Math.min(1, 0.4 + (n / finer) * 0.12), level: level[i] }
    })
    for (let pass = 0; pass < 4; pass++) points = eased(points)
    draw(path, points, false)
  }

  function draw(path: number[], centre: RiverPoint[], isMain: boolean) {
    const last = path[path.length - 1]
    const target = placed.get(last)
    if (riverOf[last] && !target) return
    const other = target && rivers[target[0]].points
    /** It joins the other one on its way down, not against the stream: `further`: how many points further on, at most. */
    const joined = (further: number): RiverPoint[] => {
      const line = [...centre]
      if (!other) return line
      const at = Math.min(target[1], other.length - 1)
      const back = line[Math.max(0, line.length - 1 - 3 * finer)]
      const end = other[Math.min(other.length - 1, at + Math.round((1 - along(other, at, back, other[at])) * further))]
      const [dx, dy] = [end.x - line[line.length - 1].x, end.y - line[line.length - 1].y]
      const reach = Math.min(line.length - 1, (4 + (further >> 3)) * finer)
      for (let n = line.length - reach; n < line.length; n++) {
        const part = ((n - (line.length - 1 - reach)) / reach) ** 2
        line[n] = { ...line[n], x: line[n].x + dx * part, y: line[n].y + dy * part }
      }
      return line
    }
    // With all of its bends. If those get it into trouble, with less of them.
    const tries = [7, 14, 28, 50].flatMap((further) => [1, 0.6, 0.3, 0].map((wild) => ({ wild, further })))
    for (const [n, { wild, further }] of tries.entries()) {
      const isLast = n === tries.length - 1
      const { points, at } = bends(joined(further), wild)
      let end = points.length - 1
      let join: ReturnType<typeof net.crossing> = null
      for (let n = 1; n < points.length && !join; n++) {
        join = net.crossing(points[n - 1], points[n])
        if (join) end = n
      }
      const lost = points.length - 1 - end
      if (!isLast && (crossesItself(points.slice(0, end + 1)) || lost * STEP > 5)) continue
      const kept = points.slice(0, end + 1)
      const theirs = join ? rivers[join.river].points : other
      if (theirs && !isLast) {
        const met = join ? join.at : nearestTo(theirs, kept[end])
        if (along(theirs, met, kept[Math.max(0, end - 8)], kept[end]) < -0.1) continue
      }
      if (join) {
        const met = rivers[join.river].points
        const [a, b] = [met[join.at - 1], met[join.at]]
        kept[end] = { ...kept[end], x: join.x, y: join.y, level: a.level + (b.level - a.level) * join.part }
      } else if (other) kept[end] = { ...kept[end], level: Math.min(kept[end].level, other[other.length - 1].level) }
      if (kept.length * STEP < (mustShow[path[0]] ? 0.2 : 3)) return
      for (let n = kept.length - 2; n >= 0; n--) kept[n].level = Math.max(kept[n].level, kept[n + 1].level)
      // It only gets wider.
      for (let n = 1; n < kept.length; n++) kept[n].half = Math.max(kept[n].half, kept[n - 1].half)
      const id = rivers.length
      const made = withFalls(kept)
      rivers.push({ points: made, isMain, into: join || other ? 'river' : isSea[last] ? 'sea' : 'lake' })
      net.add(made, id)
      // The falls have put some points in between.
      path.forEach((i, n) => {
        if (placed.has(i) || (n === path.length - 1 && (isSea[i] || lakeOf[i]))) return
        const spot = points[Math.min(end, at[n])]
        const index = made.indexOf(spot)
        placed.set(i, [id, index < 0 ? made.length - 1 : index])
      })
      if (!isMain) delta(id)
      return
    }
  }

  /**
   * A large river that gets to the sea over low, flat land drops its sand there and splits up, again and again. Every arm
   * takes part of the water: together they have as much as there was.
   */
  function delta(id: number) {
    const main = rivers[id].points
    const mouth = main[main.length - 1]
    if (rivers[id].into !== 'sea' || mouth.half < DELTA) return
    const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot((a.x - b.x) * across(b.y), a.y - b.y)
    // Where it begins: the larger the river, the further from the sea. Only where the land is low.
    const size = Math.min(17, 5 + mouth.half * 18, main.length * STEP * 0.5)
    let first = main.length - 1
    while (first > 0 && apart(main[first], mouth) < size && main[first].level < 5) first--
    const wide = apart(main[first], mouth)
    if (wide < 3.5) return
    const cellOf = ({ x, y }: { x: number; y: number }) => Math.min(height - 1, Math.max(0, Math.round(y * finer))) * width + ((Math.round(x * finer) + width) % width)

    /** One arm: which river it is, from which of its points it's in the delta, where it came from, and where others leave it. */
    interface Arm { id: number; from: number; of?: Arm; at: number; splits: number[] }
    const arms: Arm[] = [{ id, from: first, at: 0, splits: [] }]
    /** Less water for an arm from one of its points on. Those that leave it further down get less too, and take that part of the loss along. */
    const takeFrom = (arm: Arm, from: number, amount: number) => {
      const line = rivers[arm.id].points
      const had = line.map(({ half }) => waterOf(half))
      let missing = amount
      for (let n = from + 1; n < line.length; n++) {
        for (const other of arms) {
          if (other.of !== arm || other.at !== n - 1 || other.at <= from) continue
          const lost = (missing * waterOf(rivers[other.id].points[0].half)) / had[n - 1]
          takeFrom(other, -1, lost)
          missing -= lost
        }
        line[n].half = halfOf(had[n] - missing)
      }
    }
    const mouths = [mouth]
    // Places on the coast around the mouth, the ones furthest from any other mouth first.
    const coast: { x: number; y: number }[] = []
    for (let cy = Math.floor((mouth.y - wide) * finer); cy <= (mouth.y + wide) * finer; cy++) {
      for (let cx = Math.floor((mouth.x - wide / across(mouth.y)) * finer); cx <= (mouth.x + wide / across(mouth.y)) * finer; cx++) {
        if (cy < 1 || cy >= height - 1) continue
        const i = cy * width + ((cx + width) % width)
        const spot = { x: cx / finer, y: cy / finer }
        if (isSea[i] && around(i).some((j) => !isSea[j]) && apart(spot, mouth) < wide * 0.95 && apart(spot, main[first]) < wide * 1.35) coast.push(spot)
      }
    }
    const most = Math.min(8, Math.round(1.5 + mouth.half * 9))
    for (let tries = 0; tries < 60 && coast.length && arms.length <= most; tries++) {
      const away = (spot: { x: number; y: number }) => Math.min(...mouths.map((other) => apart(spot, other)))
      // Not all the same distance: a bit of chance, always the same one.
      const worth = (spot: { x: number; y: number }) => Math.min(away(spot), wide * 0.34) + bump(spot.x * 0.9, spot.y * 0.9, 41.5) * 0.8 - apart(spot, mouth) * 0.12
      const to = coast.reduce((best, spot) => (worth(spot) > worth(best) ? spot : best))
      coast.splice(coast.indexOf(to), 1)
        if (away(to) < Math.max(1.5, wide * 0.12)) continue
      if (branch(to)) mouths.push({ ...to, half: 0, level: 0 })
    }

    /** A new arm to a place on the coast, from the best place on one there already is. */
    function branch(to: { x: number; y: number }): boolean {
      const places = arms.flatMap((arm) => {
        const line = rivers[arm.id].points
        const found: { arm: Arm; at: number; cost: number }[] = []
        for (let at = Math.max(arm.from, 8); at < line.length - 12; at += 5) {
          const [here, ahead] = [line[at], line[Math.min(line.length - 1, at + 14)]]
          const far = apart(to, here)
          if (far < 2.5 || arm.splits.some((split) => Math.abs(split - at) * STEP < 1.6)) continue
          const [ax, ay, bx, by] = [(ahead.x - here.x) * across(here.y), ahead.y - here.y, (to.x - here.x) * across(here.y), to.y - here.y]
          const turn = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1))))
          // Forward, but clearly to one side.
          if (turn > 1.25 || turn < 0.3) continue
          found.push({ arm, at, cost: far + turn * 3 })
        }
        return found
      })
      places.sort((a, b) => a.cost - b.cost)
      for (const { arm, at } of places.slice(0, 24)) {
        const line = rivers[arm.id].points
        const [here, ahead] = [line[at], line[at + 10]]
        // About a third of what comes past.
        const takes = waterOf(here.half) * (0.33 + bump(here.x, here.y, 47.5) * 0.12)
        const half = halfOf(takes)
        const far = apart(to, here)
        // First a bit along with the other one, then to the sea.
        const [mx, my] = [here.x + ((ahead.x - here.x) / 2) * far * 0.22, here.y + ((ahead.y - here.y) / 2) * far * 0.22]
        const count = Math.ceil(far * 2)
        const course = Array.from({ length: count + 1 }, (_, n): RiverPoint => {
          const t = n / count
          const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t * t]
          return { x: here.x * a + mx * b + to.x * c, y: here.y * a + my * b + to.y * c, half, level: Math.max(0.02, here.level * (1 - t)) }
        })
        for (const wild of [0.8, 0.45, 0.15, 0]) {
          const { points } = bends(course, wild)
          const wet = points.findIndex((point) => isSea[cellOf(point)])
          const kept = wet < 0 ? points : points.slice(0, wet + 1)
          if (kept.length * STEP < 2.2 || crossesItself(kept)) continue
          const isFree = kept.every((point, n) => {
            const i = cellOf(point)
            // Not through a hill, a lake, a city or another river. The river made the land here, so it needn't be flat yet.
            if (n < kept.length - 1 && (isLake[i] || lakeOf[i] || up[i] > here.level + 5 + mouth.half * 9 || basin.avoid(point.x, point.y) > 9)) return false
            if (n > 1 && net.crossing(kept[n - 1], point)) return false
            // Room for land between it and the others.
            return n * STEP < 1.6 + (line[at].half + half) * 4 || n % 3 > 0 || arms.every((other) => rivers[other.id].points.every((p, k) => k < other.from - 20 || k % 3 > 0 || apart(p, point) > p.half + half + 0.35))
          })
          if (!isFree) continue
          kept[kept.length - 1].level = Math.min(kept[kept.length - 1].level, 0.02)
          const next = rivers.length
          rivers.push({ points: kept, isMain: rivers[id].isMain, into: 'sea', isArm: true })
          net.add(kept.slice(1), next)
          // What's left for the one it came from, and for those that leave that one further on.
          takeFrom(arm, at, takes)
          arm.splits.push(at)
          arms.push({ id: next, from: 10, of: arm, at, splits: [] })
          return true
        }
      }
      return false
    }
  }

  /** Whether something goes the same way as a river does there: from 1 for exactly that to −1 for the opposite. */
  function along(river: RiverPoint[], at: number, from: RiverPoint, to: RiverPoint): number {
    const [a, b, c] = [river[Math.max(0, at - 5)], river[Math.min(river.length - 1, at + 5)], across(to.y)]
    const [ox, oy, tx, ty] = [(b.x - a.x) * c, b.y - a.y, (to.x - from.x) * c, to.y - from.y]
    return (ox * tx + oy * ty) / (Math.hypot(ox, oy) * Math.hypot(tx, ty) || 1)
  }
  function nearestTo(river: RiverPoint[], { x, y }: RiverPoint): number {
    let [least, found] = [Infinity, 0]
    river.forEach((point, n) => {
      const away = Math.hypot(point.x - x, point.y - y)
      if (away < least) [least, found] = [away, n]
    })
    return found
  }

  /** With points at even distances, and bends. `at`: where each point of the line went. */
  function bends(line: RiverPoint[], wild: number): { points: RiverPoint[]; at: number[] } {
    const at: number[] = []
    const even: RiverPoint[] = []
    line.forEach((to, n) => {
      if (!n) even.push({ ...to })
      else {
        const from = line[n - 1]
        const count = Math.max(1, Math.round(Math.hypot((to.x - from.x) * across(to.y), to.y - from.y) / STEP))
        for (let k = 1; k <= count; k++) even.push(between(from, to, k / count))
      }
      at.push(even.length - 1)
    })
    let smooth = even
    for (let pass = 0; pass < 12; pass++) smooth = eased(smooth)
    // How far it can go to the side at each point: a lot over flat land, and hardly at all down a mountain.
    const last = smooth.length - 1
    const reach = 10
    let room = smooth.map(({ x, y, half }, n) => {
      const [before, after] = [smooth[Math.max(0, n - reach)], smooth[Math.min(last, n + reach)]]
      const drop = (metresOf(before.level) - metresOf(after.level)) / ((Math.min(last, n + reach) - Math.max(0, n - reach)) * STEP * 2.1 || 1)
      const lazy = 1 / (1 + (Math.max(0, drop) / 9) ** 2)
      const long = longOf(half)
      const ends = Math.min(1, (n * STEP) / long) * Math.min(1, ((last - n) * STEP) / (long * 0.7))
      // Some stretches are straighter than others.
      const mood = 0.5 + bump(x / 12, y / 12, 21.5) * 1.1 + bump(x / 4, y / 4, 27.5) * 0.8
      return wild * ends * basin.freeAt(x, y) * (0.1 + 0.9 * lazy) * Math.min(1, Math.max(0.06, mood)) * (0.7 + 0.3 * Math.min(1, half * 6))
    })
    for (let pass = 0; pass < 2; pass++) {
      const moved = shift(room)
      // Not into the sea or a lake.
      const isWet = moved.map(({ x, y }) => {
        const i = Math.min(height - 1, Math.round(y * finer)) * width + ((Math.round(x * finer) + width) % width)
        return isSea[i] || isLake[i] || around(i).some((j) => isSea[j])
      })
      const free = room.map((r, n) => {
        for (let k = Math.max(0, n - 6); k <= Math.min(last, n + 6); k++) if (isWet[k]) return r * 0.15
        return r
      })
      room = free.map((_, n) => {
        let [sum, count] = [0, 0]
        for (let k = Math.max(0, n - 5); k <= Math.min(last, n + 5); k++, count++) sum += free[k]
        return sum / count
      })
    }
    // Where a loop comes too close to another one, both get smaller.
    let points = eased(eased(shift(room)))
    for (let pass = 0; pass < 8; pass++) {
      const tight = tooClose(points, across)
      if (!tight.length) break
      const less = new Set(tight.flatMap(([a, b]) => Array.from({ length: Math.min(b, a + 60) - a + 21 }, (_, k) => a - 10 + k).concat(Array.from({ length: 21 }, (_, k) => b - 10 + k))))
      room = room.map((r, n) => (less.has(n) ? r * 0.6 : r))
      points = eased(eased(shift(room)))
    }
    return { points, at }

    function shift(room: number[]): RiverPoint[] {
      let phase = bump(line[0].x * 3.1, line[0].y * 2.7, 4.5) * 9
      return smooth.map((point, n) => {
        const { x, y, half } = point
        if (n === 0 || n === last) return { ...point }
        const long = longOf(half) * Math.max(0.6, 1.1 + bump(x / 5, y / 5, 33.5) * 1.1)
        phase += (2 * Math.PI * STEP) / long
        const [a, b, c] = [smooth[Math.max(0, n - 6)], smooth[Math.min(last, n + 6)], across(y)]
        const [ex, ey] = [(b.x - a.x) * c, b.y - a.y]
        const size = Math.hypot(ex, ey) || 1
        // Large rivers have real meanders. Small ones just wander.
        const wide = Math.min(1, half * 5)
        const wander = bump(phase * 0.29, line[0].x, 7.5) * 1.5 + bump(phase * 0.13, line[0].y, 3.5) * 1.6
        const [side, back] = [(Math.sin(phase) * (0.1 + 0.2 * wide) + wander * (0.36 - 0.18 * wide)) * room[n] * long, -Math.sin(phase * 2) * room[n] * long * 0.09 * wide]
        return { ...point, x: x + (-ey * side + ex * back) / size / c, y: y + (ex * side + ey * back) / size }
      })
    }
  }

  /** Where it comes down a lot in a short stretch, it does that at once: a waterfall. */
  function withFalls(points: RiverPoint[]): RiverPoint[] {
    const window = Math.round(1.4 / STEP)
    const drops = points.map(({ level }, n) => (n + window < points.length ? metresOf(level) - metresOf(points[n + window].level) : 0))
    const chosen: number[] = []
    for (const n of drops.map((_, n) => n).sort((a, b) => drops[b] - drops[a])) {
      const { x, y } = points[n]
      if (drops[n] < basin.fallFrom(x, y)) {
        if (drops[n] < 20) break
        continue
      }
      if (n < 3 || chosen.some((m) => Math.abs(m - n) * STEP < (basin.fallFrom(x, y) < 50 ? 2.4 : 4.5))) continue
      chosen.push(n)
    }
    if (!chosen.length) return points
    const result: RiverPoint[] = []
    for (let n = 0; n < points.length; n++) {
      result.push(points[n])
      const start = chosen.find((m) => n >= m && n < m + window)
      if (start === undefined) continue
      const [top, foot] = [points[start].level, points[start + window].level]
      const middle = start + (window >> 1)
      // What's too high for one fall is left as rapids.
      const whole = metresOf(top) - metresOf(foot)
      const rest = Math.max(0.12, (1 - HIGHEST / whole) / 2)
      // Above and below it there's still a bit of a slope.
      const [lip, pool] = [top - (top - foot) * rest, foot + (top - foot) * rest]
      if (n > start) points[n].level = n <= middle ? top + ((lip - top) * (n - start)) / (middle - start) : pool + ((foot - pool) * (n - middle - 1)) / (start + window - middle - 1)
      if (n !== middle) continue
      const [a, b] = [points[n], points[n + 1]]
      result.push({ ...between(a, b, 0.03), level: pool })
      const c = across(a.y)
      const size = Math.hypot((b.x - a.x) * c, b.y - a.y) || 1
      falls.push({ x: a.x, y: a.y, half: a.half, east: ((b.x - a.x) * c) / size, south: (b.y - a.y) / size, drop: Math.round(metresOf(lip) - metresOf(pool)) })
    }
    return result
  }

  // A pond that ended up without a river is none.
  const near = ([x, y]: Point) => rivers.some(({ points }) => points.some((point) => Math.hypot(point.x - x, point.y - y) < 0.6))
  return { rivers, lakes: lakes.filter((line) => line.some(near)), falls }
}

/** The highest waterfall there can be, in metres. */
const HIGHEST = 190
/** From which width a river has a delta: half of it, in the map's pixels. */
const DELTA = 0.12
/** How far apart the points of a river are, in the map's pixels. */
const STEP = 0.2
/** From one bend to the next one to the same side: the wider the river, the longer. */
const longOf = (half: number) => Math.min(9, Math.max(2.6, half * 22))

const between = (a: RiverPoint, b: RiverPoint, t: number): RiverPoint => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, half: a.half + (b.half - a.half) * t, level: a.level + (b.level - a.level) * t })

/** Without its corners. The ends and the levels stay the same. */
const eased = (line: RiverPoint[]): RiverPoint[] =>
  line.map((point, n) => (n === 0 || n === line.length - 1 ? { ...point } : { ...point, x: (line[n - 1].x + point.x * 2 + line[n + 1].x) / 4, y: (line[n - 1].y + point.y * 2 + line[n + 1].y) / 4 }))

/** Where the line from a to b crosses the one from c to d: how far along each, from 0 to 1. */
export function meet(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }): [number, number] | null {
  const [rx, ry, sx, sy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y]
  const across = rx * sy - ry * sx
  if (!across) return null
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / across
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / across
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null
}

export function crossesItself(points: { x: number; y: number }[]): boolean {
  const net = createNet()
  for (let n = 1; n < points.length; n++) {
    if (n > 2) net.add([points[n - 3], points[n - 2]], 0)
    if (net.crossing(points[n - 1], points[n])) return true
  }
  return false
}

/** Which points of a river nearly touch, though they aren't next to each other. */
function tooClose(points: RiverPoint[], across: (y: number) => number): [number, number][] {
  const found: [number, number][] = []
  const squares = new Map<number, number[]>()
  points.forEach(({ x, y, half }, n) => {
    const c = across(y)
    for (let ky = Math.floor(y) - 1; ky <= Math.floor(y) + 1; ky++) {
      for (let kx = Math.floor(x) - 1; kx <= Math.floor(x) + 1; kx++) {
        const near = squares.get(ky * 5000 + kx)?.find((m) => (n - m) * STEP > half * 2 + 2 && Math.hypot((points[m].x - x) * c, points[m].y - y) < half * 2 + 0.35)
        if (near !== undefined) found.push([near, n])
      }
    }
    const key = Math.floor(y) * 5000 + Math.floor(x)
    squares.set(key, [...(squares.get(key) ?? []), n])
  })
  return found
}

/** Lines, by where they are, to find quickly what's near. */
export function createNet() {
  type Piece = { river: number; at: number; a: { x: number; y: number }; b: { x: number; y: number } }
  const squares = new Map<number, Piece[]>()
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const keys: number[] = []
    for (let y = Math.floor(Math.min(a.y, b.y)); y <= Math.max(a.y, b.y); y++) for (let x = Math.floor(Math.min(a.x, b.x)); x <= Math.max(a.x, b.x); x++) keys.push(y * 5000 + x)
    return keys
  }
  return {
    add(points: { x: number; y: number }[], river: number) {
      for (let at = 1; at < points.length; at++) {
        const piece = { river, at, a: points[at - 1], b: points[at] }
        for (const key of near(piece.a, piece.b)) {
          const there = squares.get(key)
          if (there) there.push(piece)
          else squares.set(key, [piece])
        }
      }
    },
    /** The first line that's crossed on the way from a to b. */
    crossing(a: { x: number; y: number }, b: { x: number; y: number }): { river: number; at: number; part: number; x: number; y: number } | null {
      let [first, found] = [2, null as { river: number; at: number; part: number; x: number; y: number } | null]
      for (const key of near(a, b)) {
        for (const piece of squares.get(key) ?? []) {
          const met = meet(a, b, piece.a, piece.b)
          if (met && met[0] < first) [first, found] = [met[0], { river: piece.river, at: piece.at, part: met[1], x: a.x + (b.x - a.x) * met[0], y: a.y + (b.y - a.y) * met[0] }]
        }
      }
      return found
    },
  }
}

/** A closed line with its corners cut off. */
function rounder(line: Point[]): Point[] {
  return line.slice(1).flatMap((to, n): Point[] => {
    const from = line[n]
    return [
      [from[0] * 0.75 + to[0] * 0.25, from[1] * 0.75 + to[1] * 0.25],
      [from[0] * 0.25 + to[0] * 0.75, from[1] * 0.25 + to[1] * 0.75],
    ]
  })
}

/** Up to how many kilometres from a river the land is shaped by it. */
export const VALLEY = 3.4
/**
 * The land around a river. At its banks it's as high as the water, and from there it goes up to what it was, over a longer
 * way for a deeper valley. `away`: kilometres to the bank.
 */
export function carved(up: number, level: number, away: number): number {
  if (away >= VALLEY) return up
  const deep = Math.abs(up - level)
  // In the mountains it's steep right from the river. In the lowlands the banks are flat, and it goes up further on.
  const gorge = Math.min(1, Math.max(0, (deep - 5) / 9))
  const wide = Math.min(VALLEY, (0.9 + deep * 0.12) * gorge + 3 * (1 - gorge))
  const t = Math.min(1, Math.max(0, away / wide))
  return level + (up - level) * (t * (2 - t) * gorge + t * t * (3 - 2 * t) * (1 - gorge))
}

export interface AuditResult {
  rivers: number
  /** What's wrong, in words. */
  wrong: string[]
}
/** Goes past all rivers, looking for what water doesn't do. */
export function audit(rivers: River[], isWater: (x: number, y: number) => boolean): AuditResult {
  const wrong: string[] = []
  const net = createNet()
  const where = ({ x, y }: { x: number; y: number }) => `${x.toFixed(1)}, ${y.toFixed(1)}`
  rivers.forEach(({ points, into, isArm }, id) => {
    const last = points[points.length - 1]
    for (let n = 1; n < points.length; n++) {
      if (points[n].level > points[n - 1].level + 1e-4) {
        wrong.push(`goes up at ${where(points[n])}`)
        break
      }
    }
    if (crossesItself(points)) wrong.push(`crosses itself, from ${where(points[0])}`)
    // An arm of a delta begins on another river.
    for (let n = isArm ? 2 : 1; n < points.length - 1; n++) {
      const met = net.crossing(points[n - 1], points[n])
      if (!met) continue
      wrong.push(`crosses another river at ${where(met)}`)
      break
    }
    if (into === 'river') {
      let nearest = Infinity
      let theirs = 0
      rivers.forEach(({ points: other }, n) => {
        if (n === id) return
        for (let k = 1; k < other.length; k++) {
          const [a, b] = [other[k - 1], other[k]]
          if (Math.abs(a.x - last.x) > 1 || Math.abs(a.y - last.y) > 1) continue
          const [dx, dy] = [b.x - a.x, b.y - a.y]
          const t = Math.min(1, Math.max(0, ((last.x - a.x) * dx + (last.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
          const away = Math.hypot(a.x + dx * t - last.x, a.y + dy * t - last.y)
          if (away < nearest) [nearest, theirs] = [away, Math.min(a.level, b.level)]
        }
      })
      if (nearest > 0.05) wrong.push(`ends in the middle of nowhere at ${where(last)}`)
      else if (theirs > last.level + 1e-3) wrong.push(`runs up into another river at ${where(last)}`)
    } else if (!isWater(last.x, last.y)) wrong.push(`doesn't reach the water at ${where(last)}`)
    net.add(points, id)
  })
  return { rivers: rivers.length, wrong }
}
