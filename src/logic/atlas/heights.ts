import { project, toVector, type Size, type View } from './camera'
import type { LatLon } from './healpix'

// The lines of equal height: public/atlas/heights.json, made by scripts/atlas.ts.

/** Metres from one line to the next. Every fifth one is a main line, which has its height on it. */
export const HEIGHT_STEP = 200
export const isMain = (metres: number) => metres % (HEIGHT_STEP * 5) === 0

export interface HeightLine {
  metres: number
  line: LatLon[]
}

/** In the file, each line is its height, where it starts, and how much further each point is, in hundredths of a degree. */
export function readHeights(file: number[][]): HeightLine[] {
  return file.map(([metres, ...steps]) => {
    let [lat, lon] = [0, 0]
    const line: LatLon[] = []
    for (let n = 0; n + 1 < steps.length; n += 2) {
      lat += steps[n]
      lon += steps[n + 1]
      line.push({ lat: lat / 100, lon: lon / 100 })
    }
    return { metres, line }
  })
}

/** From how close the numbers are shown, and how far apart they are at least, in pixels. */
const NUMBERS_UNTIL = 0.6
const APART = 110

export interface HeightNumber {
  metres: number
  x: number
  y: number
}

/** The numbers on the lines in view. The main lines first, and never two close together. */
export function numbersFor(lines: readonly HeightLine[], view: View, size: Size): HeightNumber[] {
  if (view.altitude > NUMBERS_UNTIL) return []
  const facing = toVector(view)
  const shown: HeightNumber[] = []
  for (const main of [true, false]) {
    // The ones in between have a number of their own only up close.
    if (!main && view.altitude > NUMBERS_UNTIL / 3) continue
    for (const { metres, line } of lines) {
      if (isMain(metres) !== main) continue
      // A few places along each line are enough: always the same ones, so the numbers stay where they are.
      for (let n = Math.min(4, line.length >> 1); n < line.length; n += 12) {
        const there = toVector(line[n])
        if (facing[0] * there[0] + facing[1] * there[1] + facing[2] * there[2] < 0.6) continue
        const at = project(view, size, line[n])
        if (!at || at.x < 20 || at.y < 20 || at.x > size.width - 20 || at.y > size.height - 20) continue
        if (!shown.some((other) => Math.hypot(other.x - at.x, other.y - at.y) < APART)) shown.push({ metres, ...at })
      }
    }
  }
  return shown
}
