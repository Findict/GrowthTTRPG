import { DETAILS } from '@/data/atlas'
import { focusOf, MIN_ALTITUDE, toVector, type Size, type View } from './camera'
import { childrenOf, detailTiles, FACES, latLonToFace, SIDE, tileToLatLon, type LatLon, type Tile } from './healpix'

// Which of the globe's images to show: coarse ones from far away, finer ones close by, and none on the far side.

/** Pixels along a tile's side, and how many levels the whole globe has: as scripts/atlas.ts makes them. */
export const TILE_SIZE = 512
export const LEVELS = 5
/** How many levels have images of what lies over the land, like who lives where. Closer by, those are only stretched. */
export const OVERLAY_LEVELS = 4

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const angle = (a: readonly number[], b: readonly number[]) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))))

const bounds = new Map<string, { middle: number[]; radius: number }>()
export const tileKey = ({ level, face, x, y }: Tile) => `${level}/${face}/${x}/${y}`

/** The closer images that some areas have. */
const details = new Set(detailTiles(DETAILS, LEVELS).map(tileKey))
const exists = (tile: Tile) => tile.level < LEVELS || details.has(tileKey(tile))

/** How close you can get to a place before its images have nothing more to show. */
export function closestAt(place: LatLon): number {
  const { face, u, v } = latLonToFace(place)
  let level = LEVELS - 1
  const at = (level: number, part: number) => Math.min(2 ** level - 1, Math.floor(part * 2 ** level))
  while (exists({ level: level + 1, face, x: at(level + 1, u), y: at(level + 1, v) })) level++
  return MIN_ALTITUDE / 2 ** (level - LEVELS + 1)
}

/** A circle on the globe with the whole tile in it. */
function boundsOf(tile: Tile) {
  const key = tileKey(tile)
  let found = bounds.get(key)
  if (!found) {
    const middle = toVector(tileToLatLon(tile, 0.5, 0.5))
    const corners = [0, 1, 2, 3].map((n) => toVector(tileToLatLon(tile, n & 1, n >> 1)))
    found = { middle, radius: Math.max(...corners.map((corner) => angle(middle, corner))) * 1.05 }
    bounds.set(key, found)
  }
  return found
}

/**
 * `density`: how many of the screen's own pixels are in a CSS pixel. The nearest to the middle come first. Where only some
 * of a tile has closer images, it's there itself too, to go under them.
 */
export function pickTiles(view: View, size: Size, density = 1): Tile[] {
  const distance = 1 + view.altitude
  const facing = toVector(view)
  const focus = focusOf(size, view.altitude)
  // How far from the middle you can see: to the corner of the screen, or the horizon.
  const horizon = Math.acos(1 / distance)
  const corner = Math.atan(Math.hypot(size.width, size.height) / 2 / focus)
  const beyond = distance * Math.sin(corner)
  const reach = beyond >= 1 ? horizon : Math.min(horizon, Math.asin(beyond) - corner)

  const picked: { tile: Tile; away: number }[] = []
  const visit = (tile: Tile) => {
    const { middle, radius } = boundsOf(tile)
    const away = angle(facing, middle)
    if (away > reach + radius) return
    // At its nearest point.
    const near = distance - Math.cos(Math.max(0, away - radius))
    const pixels = ((SIDE / 2 ** tile.level) * focus * density) / near
    const closer = pixels > TILE_SIZE * 1.25 ? childrenOf(tile).filter(exists) : []
    if (closer.length < 4) picked.push({ tile, away })
    closer.forEach(visit)
  }
  for (let face = 0; face < FACES; face++) visit({ level: 0, face, x: 0, y: 0 })
  return picked.sort((a, b) => a.away - b.away).map(({ tile }) => tile)
}
