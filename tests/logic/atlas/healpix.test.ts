import { describe, expect, it } from 'vitest'
import { childrenOf, detailTiles, FACES, faceToLatLon, latLonToFace, tilePath, tileToLatLon, type LatLon } from '@/logic/atlas/healpix'

// Around the globe, off the exact edges between faces, where a place is on two of them.
const places: LatLon[] = []
for (let lat = -88.3; lat < 90; lat += 7.7) for (let lon = -179.1; lon < 180; lon += 13.3) places.push({ lat, lon })

describe('the 12 squares of the globe', () => {
  it('give back the place they were asked for', () => {
    for (const place of places) {
      const { face, u, v } = latLonToFace(place)
      expect(u >= 0 && u <= 1 && v >= 0 && v <= 1).toBe(true)
      const back = faceToLatLon(face, u, v)
      expect(back.lat).toBeCloseTo(place.lat, 6)
      expect(back.lon).toBeCloseTo(place.lon, 6)
    }
  })

  it('are all used, and all as large', () => {
    // Evenly spread over the globe: every face gets about a twelfth.
    const counts = Array<number>(FACES).fill(0)
    const total = 24000
    for (let n = 0; n < total; n++) {
      const lat = (Math.asin(1 - (2 * n + 1) / total) * 180) / Math.PI
      counts[latLonToFace({ lat, lon: n * 137.50776405 }).face]++
    }
    for (const count of counts) expect(Math.abs(count / total - 1 / FACES)).toBeLessThan(0.003)
  })

  it('meet at the poles', () => {
    for (const face of [0, 1, 2, 3]) expect(faceToLatLon(face, 1, 1).lat).toBeCloseTo(90)
    for (const face of [8, 9, 10, 11]) expect(faceToLatLon(face, 0, 0).lat).toBeCloseTo(-90)
  })
})

it('a tile splits into four that cover it', () => {
  const tile = { level: 1, face: 5, x: 1, y: 0 }
  const children = childrenOf(tile)
  expect(children.map(tilePath)).toEqual(['2/5-2-0', '2/5-3-0', '2/5-2-1', '2/5-3-1'])
  expect(tileToLatLon(children[0], 0, 0)).toEqual(tileToLatLon(tile, 0, 0))
  expect(tileToLatLon(children[3], 1, 1)).toEqual(tileToLatLon(tile, 1, 1))
  expect(tileToLatLon(children[0], 1, 1)).toEqual(tileToLatLon(tile, 0.5, 0.5))
})

describe('areas with closer images', () => {
  it('are the whole globe without an outline', () => {
    expect(detailTiles([{ level: 3 }], 2)).toHaveLength(FACES * (4 ** 2 + 4 ** 3))
  })

  it('along a path have all of it, and not much else', () => {
    const along: [number, number][] = [[20, 178], [22, 179.5], [23, -179]]
    const tiles = detailTiles([{ level: 7, along, across: 2 }], 7)
    const found = new Set(tiles.map(tilePath))
    for (const [lat, lon] of [[20.5, 178.375], [22, 179.5], [22.5, -179.75]]) {
      const { face, u, v } = latLonToFace({ lat, lon })
      expect(found).toContain(tilePath({ level: 7, face, x: Math.floor(u * 128), y: Math.floor(v * 128) }))
    }
    // 45 km, with tiles of 5 km.
    expect(tiles.length).toBeLessThan(40)
  })
})
