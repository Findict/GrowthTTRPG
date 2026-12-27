// Shapes on the ground, in metres: to the east, and to the south. What the cities are built from (city.ts).

export type Point = [number, number]

/** What's left of a shape on one side of a line. The shape can't have dents. */
export function cut(shape: Point[], nx: number, ny: number, upTo: number): Point[] {
  const kept: Point[] = []
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length]
    const [da, db] = [a[0] * nx + a[1] * ny - upTo, b[0] * nx + b[1] * ny - upTo]
    if (da <= 0) kept.push(a)
    if (da < 0 !== db < 0 && da !== db) kept.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)])
  })
  return kept
}
/** Twice the surface: below 0 when its corners go the other way around. */
export const turning = (shape: Point[]) =>
  shape.reduce((sum, [x, y], i) => sum + x * shape[(i + 1) % shape.length][1] - shape[(i + 1) % shape.length][0] * y, 0)
export const surface = (shape: Point[]) => Math.abs(turning(shape)) / 2
export const middleOf = (shape: Point[]): Point => [
  shape.reduce((sum, [x]) => sum + x, 0) / shape.length,
  shape.reduce((sum, [, y]) => sum + y, 0) / shape.length,
]
/** Each side: where it starts and ends, how long it is, and which way is out. */
export function sidesOf(shape: Point[]) {
  const way = Math.sign(turning(shape))
  return shape.flatMap((from, i) => {
    const to = shape[(i + 1) % shape.length]
    const long = Math.hypot(to[0] - from[0], to[1] - from[1])
    if (long < 0.01) return []
    const out: Point = [((to[1] - from[1]) / long) * way, ((from[0] - to[0]) / long) * way]
    return [{ from, to, long, out }]
  })
}
/** Smaller, by as much on every side. */
export const inset = (shape: Point[], by: number): Point[] =>
  sidesOf(shape).reduce((left, { from, out }) => cut(left, out[0], out[1], from[0] * out[0] + from[1] * out[1] - by), shape)
/** How far a place in a shape is from its nearest side. */
export const fromSide = (shape: Point[], [x, y]: Point) =>
  Math.min(...sidesOf(shape).map(({ from, out }) => Math.abs((x - from[0]) * out[0] + (y - from[1]) * out[1])))
/** Which way its longest side goes. */
export function longest(shape: Point[]): Point {
  const { from, to, long } = sidesOf(shape).reduce((most, side) => (side.long > most.long ? side : most))
  return [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
}
/** A strip from one point to another. */
export function strip([ax, ay]: Point, [bx, by]: Point, wide: number): Point[] {
  const length = Math.hypot(bx - ax, by - ay) || 1
  const [nx, ny] = [((by - ay) / length) * (wide / 2), ((ax - bx) / length) * (wide / 2)]
  return [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]
}
export const circle = ([x, y]: Point, radius: number, corners = 12): Point[] =>
  Array.from({ length: corners }, (_, n) => [
    x + Math.cos(((n * 2 + 1) / corners) * Math.PI) * radius,
    y + Math.sin(((n * 2 + 1) / corners) * Math.PI) * radius,
  ])
/** The outline around some points. */
export function around(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (all: Point[]) => {
    const line: Point[] = []
    for (const p of all) {
      while (line.length > 1) {
        const [a, b] = line.slice(-2)
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break
        line.pop()
      }
      line.push(p)
    }
    return line.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}
