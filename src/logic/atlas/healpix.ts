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

/** Its file, without the folder: "0/5-0-0.png" is level 0, face 5. */
export const tilePath = ({ level, face, x, y }: Tile) => `${level}/${face}-${x}-${y}.png`

/** −180 up to 180. */
export const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180
