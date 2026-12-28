// Moves the outlines on the generator's map to where people would draw them: along rivers, over the ridges of mountains and
// along the edge of the Highlands. Of every area the heart stays what it was. From there each grows back towards the
// others, slowly over water and mountains, so that's where they meet.

import { Queue, type Point } from './terrain.ts'

export interface Areas {
  width: number
  height: number
  /** What each pixel belongs to, 0 for nothing. Changed in place. */
  areas: Uint16Array
  land: Uint8Array
  /** How hard it is to cross each pixel: 0 for open land. */
  hard: (i: number) => number
  /** How many pixels an outline can move, at most. */
  most: number
  /** Which other pixels are up for grabs too, if any. */
  also?: (i: number) => boolean
}

export function regrow({ width, height, areas, land, hard, most, also }: Areas): void {
  const total = width * height
  const isLand = (i: number) => land[i] > 127
  const around = (i: number): number[] => {
    const x = i % width
    return [x ? i - 1 : i + width - 1, x < width - 1 ? i + 1 : i - width + 1, i - width, i + width].filter((j) => j >= 0 && j < total)
  }
  // Everything near an outline is up for grabs.
  const away = new Uint8Array(total)
  let edge: number[] = []
  for (let i = 0; i < total; i++) {
    if (!isLand(i) || !areas[i]) continue
    for (const j of around(i)) {
      if (isLand(j) && areas[j] !== areas[i]) {
        away[i] = 1
        edge.push(i)
        break
      }
    }
  }
  const freed = [...edge]
  for (let step = 2; step <= most; step++) {
    const next: number[] = []
    for (const i of edge) {
      for (const j of around(i)) {
        if (away[j] || !isLand(j) || areas[j] !== areas[i]) continue
        away[j] = step
        next.push(j)
        freed.push(j)
      }
    }
    edge = next
  }
  // An area that's narrower than that everywhere keeps its middle.
  const deepest = new Map<number, number>()
  const hasHeart = new Set<number>()
  for (let i = 0; i < total; i++) if (isLand(i) && areas[i] && !away[i]) hasHeart.add(areas[i])
  for (const i of freed) if (!hasHeart.has(areas[i])) deepest.set(areas[i], Math.max(deepest.get(areas[i]) ?? 0, away[i]))
  if (also) for (let i = 0; i < total; i++) if (also(i) && areas[i] && !away[i] && isLand(i)) freed.push(i)
  const was = Uint16Array.from(freed, (i) => areas[i])
  const isFree = new Uint8Array(total)
  freed.forEach((i, n) => {
    const deep = deepest.get(was[n])
    // Only when there's enough of it to matter.
    if (deep !== undefined && deep > most * 0.25 && away[i] > deep * 0.7 && !also?.(i)) return
    isFree[i] = 1
    areas[i] = 0
  })
  const queue = new Queue()
  const cost = new Float32Array(total).fill(Infinity)
  const reach = (i: number, from: number) => {
    for (const j of around(i)) {
      if (!isFree[j]) continue
      const there = from + 1 + hard(j)
      if (there >= cost[j]) continue
      cost[j] = there
      areas[j] = areas[i]
      queue.add(j, there)
    }
  }
  for (let i = 0; i < total; i++) if (areas[i] && isLand(i) && !isFree[i]) reach(i, 0)
  while (queue.size) {
    const i = queue.take()
    if (!isFree[i]) continue
    isFree[i] = 0
    reach(i, cost[i])
  }
  // What nothing could get to, like a cape of its own, stays as it was.
  freed.forEach((i, n) => {
    if (!areas[i]) areas[i] = was[n]
  })
}

/** The easiest way through all of these points, one pixel at a time. `cost`: how hard each pixel is, above 0. */
export function courseThrough(points: Point[], width: number, height: number, cost: (i: number) => number): Point[] {
  const course: Point[] = [points[0]]
  for (let n = 1; n < points.length; n++) {
    const [from, to] = [points[n - 1], points[n]].map(([x, y]) => Math.round(y) * width + Math.round(x))
    const [spent, before, queue] = [new Map([[from, 0]]), new Map<number, number>(), new Queue()]
    const done = new Set<number>()
    queue.add(from, 0)
    while (queue.size) {
      const i = queue.take()
      if (i === to) break
      if (done.has(i)) continue
      done.add(i)
      const [x, y] = [i % width, Math.floor(i / width)]
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height) continue
          const j = i + dy * width + dx
          const there = spent.get(i)! + (Math.hypot(dx, dy) * (cost(i) + cost(j))) / 2
          if (there >= (spent.get(j) ?? Infinity)) continue
          spent.set(j, there)
          before.set(j, i)
          queue.add(j, there)
        }
      }
    }
    const part: Point[] = [points[n]]
    for (let i = before.get(to); i !== undefined && i !== from; i = before.get(i)) part.push([i % width, Math.floor(i / width)])
    course.push(...part.reverse())
  }
  return course
}

/**
 * Divides two areas again, along a line from one side of them to the other: whatever `seeds` (a pixel of each) can get to
 * without crossing the line. Other areas stay as they are, and so do islands. `isLine`: 1 for each pixel of the line.
 */
export function divide({ width, height, areas, land }: Pick<Areas, 'width' | 'height' | 'areas' | 'land'>, seeds: [number, number], isLine: Uint8Array): void {
  const both = seeds.map((i) => areas[i])
  const isTheirs = (i: number) => i >= 0 && i < width * height && land[i] > 127 && both.includes(areas[i])
  const found = new Uint16Array(width * height)
  let edge: number[] = [...seeds]
  seeds.forEach((i, n) => (found[i] = both[n]))
  for (const over of [false, true]) {
    // First up to the line, then what's under it.
    if (over) edge = [...found.keys()].filter((i) => found[i] && isLine[i] === 0)
    for (let steps = 0; edge.length && (!over || steps < 30); steps++) {
      const next: number[] = []
      for (const i of edge) {
        for (const j of [i - 1, i + 1, i - width, i + width]) {
          if (!isTheirs(j) || found[j] || (!over && isLine[j])) continue
          found[j] = found[i]
          next.push(j)
        }
      }
      edge = next
    }
  }
  for (let i = 0; i < found.length; i++) if (found[i]) areas[i] = found[i]
}

/** The lines between areas, on land only: from one meeting point, or the coast, to the next. */
export function linesBetween(areas: Uint16Array, land: Uint8Array, width: number, height: number): Point[][] {
  // Along the corners of pixels, with each corner linked to the next ones.
  const links = new Map<number, number[]>()
  const wide = width + 1
  const link = (a: number, b: number) => {
    links.set(a, [...(links.get(a) ?? []), b])
    links.set(b, [...(links.get(b) ?? []), a])
  }
  const differ = (i: number, j: number) => areas[i] && areas[j] && areas[i] !== areas[j] && land[i] > 127 && land[j] > 127
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x
      if (differ(i, i + 1)) link(y * wide + x + 1, (y + 1) * wide + x + 1)
      if (differ(i, i + width)) link((y + 1) * wide + x, (y + 1) * wide + x + 1)
    }
  }
  const done = new Set<string>()
  const key = (a: number, b: number) => (a < b ? `${a} ${b}` : `${b} ${a}`)
  const lines: Point[][] = []
  const ends = [...links.keys()].filter((at) => links.get(at)!.length !== 2)
  for (const start of [...ends, ...links.keys()]) {
    for (const first of links.get(start)!) {
      if (done.has(key(start, first))) continue
      const line = [start]
      let [from, at] = [start, first]
      for (;;) {
        done.add(key(from, at))
        line.push(at)
        const on = links.get(at)!
        if (on.length !== 2 || at === start) break
        const next = on[0] === from ? on[1] : on[0]
        if (done.has(key(at, next))) break
        ;[from, at] = [at, next]
      }
      lines.push(line.map((corner): Point => [(corner % wide) - 0.5, Math.floor(corner / wide) - 0.5]))
    }
  }
  return lines
}

/** Without its corners. Where it begins and ends stays the same, so it still meets the others. */
export function smoothed(line: Point[], times: number): Point[] {
  let now = line
  for (let n = 0; n < times; n++) now = now.map(([x, y], i): Point => (i === 0 || i === now.length - 1 ? [x, y] : [(now[i - 1][0] + x * 2 + now[i + 1][0]) / 4, (now[i - 1][1] + y * 2 + now[i + 1][1]) / 4]))
  return now
}

/**
 * A border from its jagged line: along the rivers it follows it has every one of their points, and it's smooth where there's no
 * river. `nearest`: which river is close to a place, and at which of its points. `least`: how many points long a stretch along
 * a river has to be. A line that just crosses a river goes on.
 */
export function ontoRivers(line: Point[], nearest: (at: Point) => [number, number] | null, rivers: { x: number; y: number }[][], least: number): { at: Point; river: boolean }[] {
  const found = line.map(nearest)
  // Stretches along one river. Losing it for a moment doesn't matter.
  const stretches: { from: number; to: number; river: number }[] = []
  found.forEach((place, n) => {
    if (!place) return
    const last = [...stretches].reverse().find(({ river, to }) => river === place[0] && n - to < least)
    if (!last) return stretches.push({ from: n, to: n, river: place[0] })
    last.to = n
  })
  const kept: typeof stretches = []
  for (const stretch of stretches.sort((a, b) => b.to - b.from - (a.to - a.from))) {
    // The longest one first. Others only get what's left.
    const [from, to] = kept.reduce(([from, to], other) => (from >= other.from && from <= other.to ? [other.to + 1, to] : to >= other.from && to <= other.to ? [from, other.from - 1] : [from, to]), [stretch.from, stretch.to])
    if (to - from >= least && !kept.some((other) => other.from <= to && other.to >= from) && found[from]?.[0] === stretch.river && found[to]?.[0] === stretch.river) kept.push({ ...stretch, from, to })
  }
  kept.sort((a, b) => a.from - b.from)

  const result: { at: Point; river: boolean }[] = []
  const between = (from: number, to: number) => {
    // From the end of one river to the start of the next, and to the ends of the line, which have to stay where they are.
    const before = result.length ? [result[result.length - 1].at] : []
    const after = kept.find((other) => other.from === to + 1)
    const [river, at] = after ? found[after.from]! : [-1, -1]
    const next: Point[] = after ? [[rivers[river][at].x, rivers[river][at].y]] : []
    const points = smoothed([...before, ...line.slice(from, to + 1), ...next], 40)
    result.push(...points.slice(before.length, next.length ? -1 : undefined).map((at) => ({ at, river: false })))
  }
  let done = 0
  for (const { from, to, river } of kept) {
    if (from > done || !result.length) between(done, from - 1)
    const [start, end] = [found[from]![1], found[to]![1]]
    const course = start <= end ? rivers[river].slice(start, end + 1) : rivers[river].slice(end, start + 1).reverse()
    result.push(...course.map(({ x, y }) => ({ at: [x, y] as Point, river: true })))
    done = to + 1
  }
  if (done < line.length) between(done, line.length - 1)
  // Lines that meet have to end in the same place, on a river or not.
  const end = (n: number): Point => {
    const place = found[n]
    return place ? [rivers[place[0]][place[1]].x, rivers[place[0]][place[1]].y] : line[n]
  }
  if (Math.hypot(result[0].at[0] - end(0)[0], result[0].at[1] - end(0)[1]) > 1e-6) result.unshift({ at: end(0), river: false })
  const last = result[result.length - 1].at
  if (Math.hypot(last[0] - end(line.length - 1)[0], last[1] - end(line.length - 1)[1]) > 1e-6) result.push({ at: end(line.length - 1), river: false })
  return result
}

/** Small loose pieces of an area, up to `most` pixels, go to the area they touch most. An island touches none, so it stays. */
export function withoutLoose({ width, height, areas, land, most }: Pick<Areas, 'width' | 'height' | 'areas' | 'land' | 'most'>): void {
  const total = width * height
  const seen = new Uint8Array(total)
  for (let start = 0; start < total; start++) {
    if (seen[start] || !areas[start] || land[start] < 128) continue
    const own = areas[start]
    const piece = [start]
    const touching = new Map<number, number>()
    seen[start] = 1
    for (let n = 0; n < piece.length; n++) {
      const i = piece[n]
      const x = i % width
      for (const j of [x ? i - 1 : i + width - 1, x < width - 1 ? i + 1 : i - width + 1, i - width, i + width]) {
        if (j < 0 || j >= total || land[j] < 128 || !areas[j]) continue
        if (areas[j] !== own) touching.set(areas[j], (touching.get(areas[j]) ?? 0) + 1)
        else if (!seen[j]) {
          seen[j] = 1
          piece.push(j)
        }
      }
    }
    if (piece.length > most || !touching.size) continue
    const [next] = [...touching].sort((a, b) => b[1] - a[1])[0]
    for (const i of piece) areas[i] = next
  }
}
