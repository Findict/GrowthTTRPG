import { project, toVector, type Size, type Vector, type View } from './camera'
import { KM_PER_DEGREE, type LatLon } from './healpix'

// Measuring on the globe: how far it is over the ground, how long that takes, and where the line goes on the screen.

export interface Point {
  x: number
  y: number
}

/** A way to travel: how far it gets you in a day, and how many hours of that day you're moving. */
export interface Travel {
  name: string
  kmPerDay: number
  hoursPerDay: number
}

const RAD = Math.PI / 180

/** The angle between two places, seen from the middle of the globe. */
function angleBetween(a: Vector, b: Vector): number {
  // Precise for places right next to each other too.
  return 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2))
}

/** The shortest way over the ground, in kilometres. */
export const distanceKm = (from: LatLon, to: LatLon) => (angleBetween(toVector(from), toVector(to)) / RAD) * KM_PER_DEGREE

/** From each point to the next. */
export const legsOf = (points: readonly LatLon[]) => points.slice(1).map((to, i) => distanceKm(points[i], to))

/** Halfway along the shortest way. */
export function halfway(from: LatLon, to: LatLon): LatLon {
  const [a, b] = [toVector(from), toVector(to)]
  const [x, y, z] = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  return { lat: Math.atan2(y, Math.hypot(x, z)) / RAD, lon: Math.atan2(x, z) / RAD }
}

const count = (value: number, unit: string) => `${value.toLocaleString('en-GB')} ${unit}${value === 1 ? '' : 's'}`
const halves = (value: number) => Math.round(value * 2) / 2

export function distanceText(km: number): string {
  if (km < 0.995) return `${Math.round(km * 100) * 10} m`
  return `${(km < 9.95 ? Math.round(km * 10) / 10 : Math.round(km)).toLocaleString('en-GB')} km`
}

/** Roughly: "40 minutes", "3.5 hours", "12 days". */
export function travelText(km: number, { kmPerDay, hoursPerDay }: Travel): string {
  const days = km / kmPerDay
  const hours = days * hoursPerDay
  if (hours < 0.95) return count(Math.max(km > 0 ? 1 : 0, hours < 0.15 ? Math.round(hours * 60) : Math.round(hours * 12) * 5), 'minute')
  if (days < 0.95) return count(halves(hours), 'hour')
  return count(days < 9.75 ? halves(days) : Math.round(days), 'day')
}

/** The shortest way between two places as lines on the screen, without what's behind the horizon or off the screen. */
export function lineOnScreen(view: View, size: Size, from: LatLon, to: LatLon): Point[][] {
  const middle = toVector(view)
  const horizon = Math.acos(1 / (1 + view.altitude))
  const lines: Point[][] = []
  let last: Point | null = null
  const isOff = (a: Point, b: Point) =>
    Math.max(a.x, b.x) < -50 || Math.max(a.y, b.y) < -50 || Math.min(a.x, b.x) > size.width + 50 || Math.min(a.y, b.y) > size.height + 50

  function visit(a: LatLon, b: LatLon, depth: number) {
    const long = angleBetween(toVector(a), toVector(b))
    const half = halfway(a, b)
    // All of it behind the horizon.
    if (angleBetween(middle, toVector(half)) > horizon + long / 2) return
    const [start, between, end] = [a, half, b].map((place) => project(view, size, place))
    if (start && between && end && long < 10 * RAD) {
      if (isOff(start, end) && isOff(start, between) && isOff(between, end)) return
      // Straight enough.
      if (Math.hypot((start.x + end.x) / 2 - between.x, (start.y + end.y) / 2 - between.y) < 0.6 || depth > 24) {
        if (last && Math.hypot(last.x - start.x, last.y - start.y) < 0.01) lines[lines.length - 1].push(end)
        else lines.push([start, end])
        last = end
        return
      }
    }
    if (depth > 24) return
    visit(a, half, depth + 1)
    visit(half, b, depth + 1)
  }
  visit(from, to, 0)
  return lines
}
