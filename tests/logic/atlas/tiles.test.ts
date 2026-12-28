import { describe, expect, it } from 'vitest'
import { findAtlasPlace, PATHS, PLACES } from '@/data/atlas'
import { FITS, MAX_ALTITUDE, MIN_ALTITUDE, placeAt, type View } from '@/logic/atlas/camera'
import { latLonToFace } from '@/logic/atlas/healpix'
import { labelsFor } from '@/logic/atlas/labels'
import { closestAt, LEVELS, pickTiles, tileKey } from '@/logic/atlas/tiles'

const size = { width: 1000, height: 700 }
const city = findAtlasPlace('veldhaven')!
const views: View[] = []
for (const altitude of [MIN_ALTITUDE, 0.6, 1.4, FITS, MAX_ALTITUDE]) for (const lat of [-85, -40, 0, 41.8, 85]) for (const lon of [-180, -47, 10, 90]) views.push({ lat, lon, altitude })

// Over the Orion Peninsula, its edge, and its city.
const closeViews: View[] = [0.15, 0.06, 0.02, 0.005, 0.001].flatMap((altitude) => [
  { lat: 15, lon: 0, altitude },
  { lat: 15, lon: 15, altitude },
  { lat: city.lat, lon: city.lon, altitude },
])

describe('the images on screen', () => {
  it('cover everything you can see, once', () => {
    for (const view of [...views, ...closeViews]) {
      const tiles = pickTiles(view, size)
      expect(new Set(tiles.map(tileKey)).size).toBe(tiles.length)
      for (let x = 0; x <= size.width; x += 50) {
        for (let y = 0; y <= size.height; y += 50) {
          const place = placeAt(view, size, x, y)
          if (!place) continue
          const { face, u, v } = latLonToFace(place)
          const covering = tiles.filter((tile) => {
            const across = 2 ** tile.level
            return tile.face === face && Math.min(across - 1, Math.floor(u * across)) === tile.x && Math.min(across - 1, Math.floor(v * across)) === tile.y
          })
          // Some of the closer ones have the one they're a part of under them.
          const levels = covering.map(({ level }) => level)
          expect(new Set(levels).size).toBe(levels.length)
          expect(covering.length).toBeGreaterThan(0)
          // On the other side of the world there are no closer ones.
          if (view.lon === 90 && view.altitude < 1) expect(covering).toHaveLength(1)
        }
      }
    }
  })

  it('are closer ones where there are any', () => {
    const levels = (place: { lat: number; lon: number }) => pickTiles({ lat: place.lat, lon: place.lon, altitude: closestAt(place) }, size).map(({ level }) => level)
    expect(Math.max(...levels(city))).toBe(10)
    expect(Math.max(...levels(findAtlasPlace('storholm')!))).toBe(10)
    // On the path through Sword Valley, between two villages.
    const [lat, lon] = PATHS[0].line[200]
    expect(Math.max(...levels({ lat, lon }))).toBeGreaterThanOrEqual(8)
    expect(Math.max(...levels({ lat: -40, lon: -64 }))).toBe(LEVELS - 1)
    expect(closestAt({ lat: -40, lon: -64 })).toBe(MIN_ALTITUDE)
    expect(closestAt(city)).toBeLessThan(0.001)
  })

  it('are the coarse ones from far away on a small screen, and the finest up close', () => {
    const far = pickTiles({ lat: 0, lon: 0, altitude: FITS }, { width: 375, height: 700 })
    expect(far.every(({ level }) => level === 0)).toBe(true)
    // The far side isn't loaded.
    expect(far.length).toBeLessThan(12)
    const near = pickTiles({ lat: 0, lon: 90, altitude: MIN_ALTITUDE }, size)
    expect(near[0].level).toBe(LEVELS - 1)
    expect(near.length).toBeLessThan(40)
  })
})

describe('the names on the globe', () => {
  const names = (view: View, selected?: string) => labelsFor(PLACES, view, size, selected).map(({ place }) => place.id)

  it('show continents from far away, and pins up close', () => {
    const far = names({ lat: 8, lon: 10, altitude: FITS })
    expect(far).toContain('marland')
    expect(far).not.toContain('highest-peak')
    const near = names({ lat: 26, lon: 60, altitude: 0.6 })
    expect(near).toContain('highest-peak')
    expect(near).not.toContain('orion')
  })

  it('show valleys closer by, and villages only from very close', () => {
    const above = (altitude: number) => names({ lat: 28.6, lon: 73.6, altitude })
    expect(above(1)).not.toContain('sword-valley')
    expect(above(0.3)).toContain('sword-valley')
    expect(above(0.3)).not.toContain('klinge')
    expect(above(0.1)).toContain('klinge')
  })

  it('show the oceans from far away', () => {
    expect(names({ lat: 0, lon: 170, altitude: FITS })).toContain('grand-ocean')
    expect(names({ lat: 50, lon: -25, altitude: FITS })).toContain('northern-ocean')
  })

  it('always show the one that is open, unless it is on the far side', () => {
    expect(names({ lat: 8, lon: 10, altitude: FITS }, 'highest-peak')).toContain('highest-peak')
    expect(names({ lat: 0, lon: 170, altitude: 1 }, 'highest-peak')).not.toContain('highest-peak')
  })
})
