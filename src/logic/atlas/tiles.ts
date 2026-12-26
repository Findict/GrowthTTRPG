import { focusOf, toVector, type Size, type View } from './camera'
import { childrenOf, FACES, tileToLatLon, type Tile } from './healpix'

// Which of the globe's images to show: coarse ones from far away, finer ones close by, and none on the far side.

/** Pixels along a tile's side, and how many levels there are: as scripts/atlas.ts makes them. */
export const TILE_SIZE = 512
export const LEVELS = 3

/** How long a level 0 tile's side is on the globe, roughly: the square root of a twelfth of its surface. */
const SIDE = Math.sqrt((4 * Math.PI) / FACES)

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const angle = (a: readonly number[], b: readonly number[]) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))))

const bounds = new Map<string, { middle: number[]; radius: number }>()
export const tileKey = ({ level, face, x, y }: Tile) => `${level}/${face}/${x}/${y}`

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

/** `density`: how many of the screen's own pixels are in a CSS pixel. The nearest to the middle come first. */
export function pickTiles(view: View, size: Size, density = 1): Tile[] {
  const distance = 1 + view.altitude
  const facing = toVector(view)
  const focus = focusOf(size)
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
    if (tile.level < LEVELS - 1 && pixels > TILE_SIZE * 1.25) childrenOf(tile).forEach(visit)
    else picked.push({ tile, away })
  }
  for (let face = 0; face < FACES; face++) visit({ level: 0, face, x: 0, y: 0 })
  return picked.sort((a, b) => a.away - b.away).map(({ tile }) => tile)
}
