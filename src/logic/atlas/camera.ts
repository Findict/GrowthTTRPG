import { wrapLon, type LatLon } from './healpix'

// Looking at the globe: where from, and what that puts where on the screen. The globe is 1 in radius; north stays up.

export interface View extends LatLon {
  /** How far above the ground the camera is, where the globe's radius is 1. */
  altitude: number
}

/** The canvas, in CSS pixels. */
export interface Size {
  width: number
  height: number
}

/** From here the globe fits on the screen, with some room around it. Further away it stays that size: see focusOf. */
export const FITS = 2.75
/** As far as it goes: from here you see 48% of the surface. All of one half would take going away forever. */
export const MAX_ALTITUDE = 24
/** Closer than this, the images of the whole globe have nothing more to show. Some areas have closer ones: closestAt in tiles.ts. */
export const MIN_ALTITUDE = 0.055
/** The closest that any images go. */
const CLOSEST = MIN_ALTITUDE / 2 ** 6
/** The poles themselves can't be in the middle: there, every direction is south. */
const MAX_LAT = 85

const RAD = Math.PI / 180
/** 1 divided by the tangent of half the field of view (35°). */
const FOCUS = 1 / Math.tan(17.5 * RAD)

/**
 * How many pixels something of 1 wide is, at a distance of 1. The same in every direction, so it's never squashed.
 *
 * Going away from where the globe fits, the camera zooms in just as much: the globe stays the same size, and more of what's
 * around its edge comes into view.
 */
export function focusOf({ width, height }: Size, altitude: number): number {
  const edge = (from: number) => Math.sqrt((1 + from) ** 2 - 1)
  return (Math.min(width, height) / 2) * FOCUS * (altitude > FITS ? edge(altitude) / edge(FITS) : 1)
}

export type Vector = [number, number, number]

export function toVector({ lat, lon }: LatLon): Vector {
  const across = Math.cos(lat * RAD)
  return [across * Math.sin(lon * RAD), Math.sin(lat * RAD), across * Math.cos(lon * RAD)]
}

/** Turns the globe so the view's middle faces the camera: x to the right, y up, z towards you. Row by row. */
export function turnTo({ lat, lon }: LatLon): number[] {
  const [sinLat, cosLat, sinLon, cosLon] = [Math.sin(lat * RAD), Math.cos(lat * RAD), Math.sin(lon * RAD), Math.cos(lon * RAD)]
  return [cosLon, 0, -sinLon, -sinLat * sinLon, cosLat, -sinLat * cosLon, cosLat * sinLon, sinLat, cosLat * cosLon]
}

const turn = (m: number[], [x, y, z]: Vector): Vector => [
  m[0] * x + m[1] * y + m[2] * z,
  m[3] * x + m[4] * y + m[5] * z,
  m[6] * x + m[7] * y + m[8] * z,
]

/** Where a place is on the screen. Null: on the far side, or less than `margin` from the horizon (from 0 to 1). */
export function project(view: View, size: Size, place: LatLon, margin = 0): { x: number; y: number } | null {
  const distance = 1 + view.altitude
  const [x, y, z] = turn(turnTo(view), toVector(place))
  if (z <= 1 / distance + margin) return null
  const scale = focusOf(size, view.altitude) / (distance - z)
  return { x: size.width / 2 + x * scale, y: size.height / 2 - y * scale }
}

/** The place at a point on the screen. Null: that's next to the globe. */
export function placeAt(view: View, size: Size, x: number, y: number): LatLon | null {
  const distance = 1 + view.altitude
  const focus = focusOf(size, view.altitude)
  const [right, up] = [(x - size.width / 2) / focus, (size.height / 2 - y) / focus]
  // Along the line from the camera, the first point that's 1 from the middle.
  const a = right * right + up * up + 1
  const inside = distance * distance - a * (distance * distance - 1)
  if (inside < 0) return null
  const far = (distance - Math.sqrt(inside)) / a
  const [px, py, pz] = [right * far, up * far, distance - far]
  const m = turnTo(view)
  const back: Vector = [m[0] * px + m[3] * py + m[6] * pz, m[1] * px + m[4] * py + m[7] * pz, m[2] * px + m[5] * py + m[8] * pz]
  return { lat: Math.asin(Math.max(-1, Math.min(1, back[1]))) / RAD, lon: Math.atan2(back[0], back[2]) / RAD }
}

export const clampView = ({ lat, lon, altitude }: View): View => ({
  lat: Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)),
  lon: wrapLon(lon),
  altitude: Math.max(CLOSEST, Math.min(MAX_ALTITUDE, altitude)),
})

/** Turned so that a place is at this point on the screen, as well as that goes. */
export function moveTo(view: View, size: Size, place: LatLon, x: number, y: number): View {
  let moved = view
  for (let n = 0; n < 4; n++) {
    const there = placeAt(moved, size, x, y)
    if (!there) break
    moved = clampView({ ...moved, lat: moved.lat + place.lat - there.lat, lon: moved.lon + wrapLon(place.lon - there.lon) })
  }
  return moved
}

/** Dragged from one point of the screen to another: the ground stays under the pointer. Next to the globe, it just turns. */
export function drag(view: View, size: Size, from: { x: number; y: number }, to: { x: number; y: number }): View {
  const [held, under] = [placeAt(view, size, from.x, from.y), placeAt(view, size, to.x, to.y)]
  // Near the edge a small step on the screen is a long way around: there it turns as if it were in the middle.
  const reach = (0.8 * focusOf(size, view.altitude)) / Math.sqrt((1 + view.altitude) ** 2 - 1)
  const nearEdge = Math.hypot(to.x - size.width / 2, to.y - size.height / 2) > reach
  if (held && under && !nearEdge && Math.abs(view.lat) < 70) return moveTo(view, size, held, to.x, to.y)
  const degrees = view.altitude / focusOf(size, view.altitude) / RAD
  return clampView({
    ...view,
    lat: view.lat + (to.y - from.y) * degrees,
    lon: view.lon - ((to.x - from.x) * degrees) / Math.max(0.2, Math.cos(view.lat * RAD)),
  })
}

/** Zoomed, with the ground at a point on the screen staying there. More than 1 is closer, but not closer than `closest`. */
export function zoom(view: View, size: Size, times: number, at?: { x: number; y: number }, closest = MIN_ALTITUDE): View {
  // Already closer, e.g. after turning away from an area with closer images: it stays there.
  const closer = clampView({ ...view, altitude: Math.max(Math.min(view.altitude, closest), view.altitude / times) })
  const held = at && placeAt(view, size, at.x, at.y)
  return held && placeAt(closer, size, at.x, at.y) && Math.abs(view.lat) < 70 ? moveTo(closer, size, held, at.x, at.y) : closer
}

/** Part of the way from one view to another, from 0 to 1. Far apart, it rises on the way there. */
export function between(from: View, to: View, part: number): View {
  const eased = part * part * (3 - 2 * part)
  const lon = wrapLon(to.lon - from.lon)
  const far = Math.min(1, Math.hypot(to.lat - from.lat, lon) / 90)
  const closer = to.altitude / from.altitude
  // Most of the way there while it's high up: close to the ground, everything would shoot past.
  const along = Math.abs(closer - 1) < 1e-6 ? eased : (closer ** eased - 1) / (closer - 1)
  return clampView({
    lat: from.lat + (to.lat - from.lat) * along,
    lon: from.lon + lon * along,
    altitude: from.altitude * closer ** eased + Math.sin(Math.PI * eased) * far * 0.6,
  })
}
