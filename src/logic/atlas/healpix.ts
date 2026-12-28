// How the globe is cut into square images: HEALPix, which astronomers use for maps of the sky. The whole sphere is 12
// squares of the same area, bent around it as diamonds: 4 around the north pole, 4 around the equator, 4 around the south
// pole. Unlike a flat map, nothing is stretched out near the poles. Zooming in, each square splits into 4, and so on.

/** A point on the globe, in degrees: north and east are positive. */
export interface LatLon {
  lat: number
  lon: number
}

/** One of the images. `level` 0 has 12 faces, each one tile; every level after it has 4 times as many. */
export interface Tile {
  level: number
  face: number
  /** Which one in the face, from 0 to 2^level − 1. */
  x: number
  y: number
}

export const FACES = 12

const RAD = Math.PI / 180

/** How far down each face's southernmost corner is, and how far around, in steps of 45°. */
const FACE_ROW = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4]
const FACE_AROUND = [1, 3, 5, 7, 0, 2, 4, 6, 1, 3, 5, 7]

/** Where a point of a face is on the globe. `u` and `v` go from 0 to 1 along its sides: (0, 0) south, (1, 1) north. */
export function faceToLatLon(face: number, u: number, v: number): LatLon {
  const row = FACE_ROW[face] - u - v
  // The rows get shorter towards the poles.
  const width = row < 1 ? row : row > 3 ? 4 - row : 1
  const z = row < 1 ? 1 - (width * width) / 3 : row > 3 ? (width * width) / 3 - 1 : ((2 - row) * 2) / 3
  const lon = width < 1e-12 ? 0 : (45 * (FACE_AROUND[face] * width + u - v)) / width
  return { lat: Math.asin(Math.min(1, Math.max(-1, z))) / RAD, lon: wrapLon(lon) }
}

/** The face a place is on, and where on it. */
export function latLonToFace({ lat, lon }: LatLon): { face: number; u: number; v: number } {
  const z = Math.sin(lat * RAD)
  const around = (((lon % 360) + 360) % 360) / 90
  if (Math.abs(z) <= 2 / 3) {
    const down = 0.5 + around - z * 0.75
    const up = 0.5 + around + z * 0.75
    const [a, b] = [Math.floor(down), Math.floor(up)]
    const face = a === b ? (a % 4) + 4 : a < b ? a % 4 : (b % 4) + 8
    return { face, u: up - b, v: 1 - (down - a) }
  }
  const quarter = Math.min(3, Math.floor(around))
  const along = around - quarter
  const size = Math.sqrt(3 * (1 - Math.abs(z)))
  const [a, b] = [along * size, (1 - along) * size]
  return z > 0 ? { face: quarter, u: 1 - b, v: 1 - a } : { face: quarter + 8, u: a, v: b }
}

/** Where a point of a tile is on the globe, from 0 to 1 along its sides. */
export function tileToLatLon({ level, face, x, y }: Tile, u: number, v: number): LatLon {
  const across = 2 ** level
  return faceToLatLon(face, (x + u) / across, (y + v) / across)
}

export const childrenOf = ({ level, face, x, y }: Tile): Tile[] =>
  [0, 1, 2, 3].map((n) => ({ level: level + 1, face, x: x * 2 + (n & 1), y: y * 2 + (n >> 1) }))

/** Its file, without the folder and the end: "0/5-0-0" is level 0, face 5. */
export const tilePath = ({ level, face, x, y }: Tile) => `${level}/${face}-${x}-${y}`

/**
 * An area with closer images than the rest of the globe. Up to `level`: all of what's in `outline`, or what's near `around` or
 * `along`. Without any of those it's everywhere.
 */
export interface DetailArea {
  level: number
  /** Its corners, as [north, east] in degrees. Not over a pole, or the 180° line. */
  outline?: [number, number][]
  /** `size`: how many kilometres across it is. */
  around?: LatLon & { size?: number }
  /** A path, as [north, east] in degrees. */
  along?: readonly (readonly [number, number])[]
  /** How many kilometres wide it is at least, around that place (when that's more than its size) or along that path. */
  across?: number
}

/** Where a few people live outside of the villages. `track`: the way there from the nearest road, if there is one. */
export interface Settlement extends LatLon {
  id: string
  style: 'farm' | 'hamlet' | 'fishers' | 'mill' | 'lodge'
  /** Kilometres across. */
  size: number
  track?: [number, number][]
}
/** The closer images for those: only what's right around them, and along their tracks. */
export const settledAreas = (settlements: readonly Settlement[]): DetailArea[] =>
  settlements.flatMap(({ lat, lon, size, track }): DetailArea[] => [
    { level: 9, along: [[lat, lon], [lat, lon]], across: size * 2 },
    ...(track ? [{ level: 8, along: track, across: 0.1 }] : []),
  ])

/** The world is 4,000 km around: a tenth of the Earth. Everything that's measured or drawn follows from this. */
export const KM_AROUND = 4000
export const KM_PER_DEGREE = KM_AROUND / 360

const RADIANS = Math.PI / 180
/** How long a level 0 tile's side is on the globe, roughly, where the globe's radius is 1: the square root of a twelfth of its surface. */
export const SIDE = Math.sqrt((4 * Math.PI) / FACES)
/** How far around a place it has images, in sides of a tile: enough for a large screen at every level. */
const AROUND = 1.5

function isInside({ lat, lon }: LatLon, outline: [number, number][]): boolean {
  let inside = false
  outline.forEach(([north, east], n) => {
    const [north2, east2] = outline[(n + 1) % outline.length]
    if (north > lat !== north2 > lat && lon < east + ((lat - north) / (north2 - north)) * (east2 - east)) inside = !inside
  })
  return inside
}

/** Whether any of a tile is near a path. */
function isAlong(tile: Tile, along: readonly (readonly [number, number])[], across: number): boolean {
  const middle = tileToLatLon(tile, 0.5, 0.5)
  const narrow = Math.cos(middle.lat * RADIANS)
  const flat = (lat: number, lon: number) => [wrapLon(lon - middle.lon) * narrow, lat - middle.lat]
  const reach = across / 2 / KM_PER_DEGREE
  // The tile as a circle first, as most of the path isn't near it. Then points all over the tile.
  const corners = [0, 1, 2, 3].map((n) => tileToLatLon(tile, n & 1, n >> 1)).map(({ lat, lon }) => flat(lat, lon))
  const radius = Math.max(...corners.map(([x, y]) => Math.hypot(x, y))) * 1.1
  const away = (n: number, x: number, y: number) => {
    const [[ax, ay], [bx, by]] = [flat(...along[n - 1]), flat(...along[n])]
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(ax + dx * t - x, ay + dy * t - y)
  }
  const near = along.flatMap((_, n) => (n && away(n, 0, 0) < radius + reach ? [n] : []))
  if (!near.length) return false
  const POINTS = 8
  for (let i = 0; i <= POINTS; i++) {
    for (let j = 0; j <= POINTS; j++) {
      const { lat, lon } = tileToLatLon(tile, i / POINTS, j / POINTS)
      const [x, y] = flat(lat, lon)
      if (near.some((n) => away(n, x, y) < Math.max(reach, radius / POINTS))) return true
    }
  }
  return false
}

/** Whether any of a tile is in an area. Looks at points all over the tile. */
function overlaps(tile: Tile, { outline, around, along, across = 0 }: DetailArea): boolean {
  if (along) return isAlong(tile, along, across)
  if (!outline && !around) return true
  const POINTS = 8
  // All of a city, at every level.
  const away = Math.max((AROUND * SIDE) / 2 ** tile.level / RADIANS, Math.max((around?.size ?? 0) * 0.62, across / 2) / KM_PER_DEGREE)
  for (let i = 0; i <= POINTS; i++) {
    for (let j = 0; j <= POINTS; j++) {
      const point = tileToLatLon(tile, i / POINTS, j / POINTS)
      if (outline && isInside(point, outline)) return true
      if (!around) continue
      const east = wrapLon(point.lon - around.lon) * Math.cos(around.lat * RADIANS)
      if (Math.hypot(point.lat - around.lat, east) < away) return true
    }
  }
  return false
}

/** The images that areas have on top of the whole globe's, which are those of the first `levels` levels. */
export function detailTiles(areas: readonly DetailArea[], levels: number): Tile[] {
  const found = new Map<string, Tile>()
  for (const area of areas) {
    const visit = (tile: Tile) => {
      if (tile.level > area.level || !overlaps(tile, area)) return
      if (tile.level >= levels) found.set(tilePath(tile), tile)
      childrenOf(tile).forEach(visit)
    }
    for (let face = 0; face < FACES; face++) visit({ level: 0, face, x: 0, y: 0 })
  }
  return [...found.values()]
}

/** −180 up to 180. */
export const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180
