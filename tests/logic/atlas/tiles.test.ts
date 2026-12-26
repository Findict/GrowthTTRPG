import { describe, expect, it } from 'vitest'
import { PLACES } from '@/data/atlas'
import { MIN_ALTITUDE, placeAt, WHOLE, type View } from '@/logic/atlas/camera'
import { latLonToFace } from '@/logic/atlas/healpix'
import { labelsFor } from '@/logic/atlas/labels'
import { LEVELS, pickTiles, tileKey } from '@/logic/atlas/tiles'

const size = { width: 1000, height: 700 }
const views: View[] = []
for (const altitude of [MIN_ALTITUDE, 0.6, 1.4, WHOLE]) for (const lat of [-85, -40, 0, 41.8, 85]) for (const lon of [-180, -47, 10, 90]) views.push({ lat, lon, altitude })

describe('the images on screen', () => {
  it('cover everything you can see, once', () => {
    for (const view of views) {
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
          expect(covering).toHaveLength(1)
        }
      }
    }
  })

  it('are the coarse ones from far away on a small screen, and the finest up close', () => {
    const far = pickTiles({ lat: 0, lon: 0, altitude: WHOLE }, { width: 375, height: 700 })
    expect(far.every(({ level }) => level === 0)).toBe(true)
    // The far side isn't loaded.
    expect(far.length).toBeLessThan(12)
    const near = pickTiles({ lat: 0, lon: 0, altitude: MIN_ALTITUDE }, size)
    expect(near[0].level).toBe(LEVELS - 1)
    expect(near.length).toBeLessThan(40)
  })
})

describe('the names on the globe', () => {
  const names = (view: View, selected?: string) => labelsFor(PLACES, view, size, selected).map(({ place }) => place.id)

  it('show continents from far away, and pins up close', () => {
    const far = names({ lat: 8, lon: 10, altitude: WHOLE })
    expect(far).toContain('marland')
    expect(far).not.toContain('highest-peak')
    const near = names({ lat: 33, lon: 5, altitude: 0.6 })
    expect(near).toContain('highest-peak')
    expect(near).not.toContain('orion')
  })

  it('always show the one that is open, unless it is on the far side', () => {
    expect(names({ lat: 8, lon: 10, altitude: WHOLE }, 'highest-peak')).toContain('highest-peak')
    expect(names({ lat: 0, lon: 150, altitude: 1 }, 'highest-peak')).not.toContain('highest-peak')
  })
})
