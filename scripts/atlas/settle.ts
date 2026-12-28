// Where people live outside of the villages: farms, hamlets, fishers, mills and lodges in the woods. Each has reasons to be
// where it is. Fishers and mills are on the water, farms on level land, and lodges far from everything. There are many
// in one stretch and none in the next, some right on the road and some a few kilometres from it.
//
// "npm run atlas -- --paths" finds them, and keeps them in src/data/json/atlas-settlements.json.

import type { Settlement } from '../../src/logic/atlas/healpix.ts'
import { bump } from './paint.ts'
import { every, flatAround, layPath, type Degrees, type Survey } from './roads.ts'
import type { Point } from './terrain.ts'

/** How many of each to look for, and how many kilometres from a path: more often near than far. `bank`: that far from the water. */
const WISHES: { style: Settlement['style']; count: number; size: [number, number]; away: [number, number]; steep: number; bank?: number }[] = [
  { style: 'mill', count: 5, size: [0.12, 0.17], away: [0, 5], steep: 25, bank: 0.03 },
  { style: 'fishers', count: 13, size: [0.1, 0.22], away: [0, 6], steep: 22, bank: 0.055 },
  { style: 'hamlet', count: 5, size: [0.18, 0.3], away: [0, 5], steep: 22, bank: 0.09 },
  { style: 'hamlet', count: 4, size: [0.18, 0.3], away: [0.04, 2.5], steep: 25 },
  { style: 'farm', count: 22, size: [0.09, 0.3], away: [0.07, 3], steep: 26 },
  { style: 'lodge', count: 8, size: [0.07, 0.13], away: [1.2, 5], steep: 45 },
]

/** `paths`: the roads they're spread out along. `places`: the villages and cities, which they stay out of. */
export function settle(paths: Degrees[][], places: { lat: number; lon: number; size: number }[], survey: Survey, kmPerDegree: number): Settlement[] {
  const middle = paths.flat().reduce((sum, [lat]) => sum + lat, 0) / paths.flat().length
  const { toKm, toDegrees } = flatAround(middle, kmPerDegree)
  const groundAt = ([x, y]: Point) => survey(...toDegrees([x, y]))
  const dryAt = (at: Point) => groundAt(at).dry
  let seed = 20
  /** From 0 to 1, and the same ones every time. */
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const kmFrom = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

  const spots = paths.flatMap((path) => every(path.map(toKm), 0.1).map((at, n, all) => ({ at, next: all[n + 1] ?? all[n - 1] })))
  const villages = places.map(({ lat, lon, size }) => ({ at: toKm([lat, lon]), size }))

  /** From a place near the water to its bank. */
  function toBank(at: Point, away: number): Point | null {
    for (let n = 0; n < 14; n++) {
      const dry = dryAt(at)
      if (Math.abs(dry - away) < 0.006) return at
      // Too far to know which way the water is.
      if (dry > 3.4) return null
      const [dx, dy] = [dryAt([at[0] + 0.03, at[1]]) - dryAt([at[0] - 0.03, at[1]]), dryAt([at[0], at[1] + 0.03]) - dryAt([at[0], at[1] - 0.03])]
      const steep = Math.hypot(dx, dy)
      if (steep < 1e-6) return null
      at = [at[0] - (dx / steep) * (dry - away) * 0.8, at[1] - (dy / steep) * (dry - away) * 0.8]
    }
    return null
  }

  /** The way to the nearest path that's on the same side of the water. None: they come and go by boat. */
  function trackFrom(at: Point): Degrees[] | undefined {
    const near = spots.map((spot) => ({ at: spot.at, away: kmFrom(spot.at, at) })).sort((a, b) => a.away - b.away)
    for (const gate of near.filter(({ away }, n) => away < 6 && n % 8 === 0).slice(0, 12)) {
      if (gate.away < 0.02) return undefined
      const steps = Math.ceil(gate.away / 0.05)
      if (Array.from({ length: steps }, (_, n) => (n + 0.5) / steps).some((t) => dryAt([at[0] + (gate.at[0] - at[0]) * t, at[1] + (gate.at[1] - at[1]) * t]) < 0.01)) continue
      // Close by it only bends a little.
      if (gate.away < 0.45) {
        const bend = (random() - 0.5) * 0.35
        const between = ([0.25, 0.5, 0.75] as const).map((t): Point => {
          const aside = Math.sin(t * Math.PI) * bend
          return [at[0] + (gate.at[0] - at[0]) * t - (gate.at[1] - at[1]) * aside, at[1] + (gate.at[1] - at[1]) * t + (gate.at[0] - at[0]) * aside]
        })
        return [at, ...between, gate.at].map(toDegrees)
      }
      const track = layPath([toDegrees(at), toDegrees(gate.at)], survey, kmPerDegree)
      return track.bridges.length ? undefined : track.line
    }
    return undefined
  }

  const found: (Settlement & { at: Point })[] = []
  for (const { style, count, size, away, steep, bank } of WISHES) {
    for (let made = 0, tries = 0; made < count && tries < count * 60; tries++) {
      const spot = spots[Math.floor(random() * spots.length)]
      // Busy stretches, and empty ones.
      if (bump(spot.at[0] / 11 + 0.5, spot.at[1] / 11 + 0.5, 4.5) * 0.9 + 0.45 < random()) continue
      const long = kmFrom(spot.at, spot.next) || 1
      const aside = (random() < 0.5 ? -1 : 1) * (away[0] + (away[1] - away[0]) * random() ** 2)
      let at: Point | null = [spot.at[0] - ((spot.next[1] - spot.at[1]) / long) * aside, spot.at[1] + ((spot.next[0] - spot.at[0]) / long) * aside]
      if (bank) at = toBank(at, bank)
      if (!at) continue
      const across = Number((size[0] + (size[1] - size[0]) * random() ** 1.5).toFixed(3))
      const near = Math.min(...spots.map((other) => kmFrom(other.at, at!)))
      if (near < 0.045 || near < away[0] * 0.8) continue
      if (villages.some((village) => kmFrom(village.at, at!) < village.size * 0.85 + 0.25)) continue
      // Neighbours here, nobody for a long way there.
      const alone = 0.4 + random() ** 2 * 3
      if (found.some((other) => kmFrom(other.at, at!) < alone)) continue
      const around = [0, 0.06, -0.06].flatMap((dx) => [0, 0.06, -0.06].map((dy) => groundAt([at![0] + dx, at![1] + dy])))
      const heights = around.map(({ high }) => high)
      if (Math.max(...heights) - Math.min(...heights) > steep) continue
      if (!bank && Math.min(...around.map(({ dry }) => dry)) < 0.04) continue
      const [lat, lon] = toDegrees(at)
      const track = trackFrom(at)
      // On land you'd want to get there.
      if (!bank && !track) continue
      found.push({ id: `${style}-${found.length + 1}`, style, lat, lon, size: across, ...(track && { track }), at })
      made++
    }
  }
  return found.map(({ at: _, ...settlement }) => settlement)
}
