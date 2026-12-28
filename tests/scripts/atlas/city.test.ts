import { describe, expect, it } from 'vitest'
import { drawCity } from '../../../scripts/atlas/city'
import { east, front, raiseStorholm, reshapeStorholm, west } from '../../../scripts/atlas/storholm'

const KM = 11.1
const village = { id: 'village', lat: 0, lon: 0, size: 0.6, style: 'village' as const, roads: [[[-0.05, 0], [0, 0], [0.05, 0.01]]] as [number, number][][] }

describe('a drawing', () => {
  it('is the same every time, and another one for another village', () => {
    const [once, twice, other] = [village, village, { ...village, id: 'other' }].map((place) => drawCity(place, () => 3, KM))
    expect(once.starts.length).toBeGreaterThan(200)
    expect(twice.corners).toEqual(once.corners)
    expect(other.corners).not.toEqual(once.corners)
  })

  it.each(['farm', 'hamlet', 'fishers', 'mill', 'lodge', 'bridge', 'stonebridge', 'storholm'] as const)('of a %s has something in it, with numbers that make sense', (style) => {
    const drawn = drawCity({ ...village, style, size: style === 'storholm' ? 1.5 : 0.2, roads: [[[0, 0], [0.01, 0.01]]] }, () => 3, KM)
    expect(drawn.starts.length).toBeGreaterThan(20)
    expect(Array.from(drawn.corners).every(Number.isFinite)).toBe(true)
  })
})

describe('a village', () => {
  // Water south of 0.1 km from the middle.
  const dry = (lat: number) => lat * KM + 0.1

  it.each(['road', 'river', 'green'] as const)('around its %s has more in it when it is larger', (layout) => {
    const [small, large] = [0.3, 0.8].map((size) => drawCity({ ...village, layout, size }, dry, KM).starts.length)
    expect(small).toBeGreaterThan(100)
    expect(large).toBeGreaterThan(small * 1.5)
  })

  it('has jetties in the water when it is on the river', () => {
    const { corners } = drawCity({ ...village, layout: 'river' }, dry, KM)
    const south = Array.from(corners).filter((_, n) => n % 2)
    expect(south.filter((y) => y > 108).length).toBeGreaterThan(20)
  })
})

describe("Storholm's mountain", () => {
  it('has five terraces, each with room for streets, between cliffs that get closer together', () => {
    let last = Infinity
    for (let level = 0; level < 5; level++) {
      const middle = front(level, 60)
      const wide = east(middle) - west(middle)
      expect(wide).toBeLessThan(last)
      expect(wide).toBeGreaterThan(400)
      last = wide
      // At both ends the rock comes forward, and closes it off.
      for (let x = west(middle) + wide * 0.2; x < east(middle) - wide * 0.2; x += 10) expect(front(level, x) - front(level + 1, x)).toBeGreaterThan(60)
    }
  })

  it('is high behind the city, and not there at all by the lake or far away', () => {
    expect(raiseStorholm(120, -900)).toBeGreaterThan(300)
    expect(raiseStorholm(0, 700)).toBe(0)
    expect(raiseStorholm(-9000, 0)).toBe(0)
    // No steps in it.
    for (let y = -3000; y < 1000; y += 20) expect(Math.abs(raiseStorholm(-300, y) - raiseStorholm(-300, y + 20))).toBeLessThan(40)
  })
})

describe("Storholm's lake", () => {
  const fresh = (x: number, y: number) => reshapeStorholm(x, y, 5000, 300)[1]

  it('is at the foot of the city, and no water of the map is left under that', () => {
    for (let x = -400; x <= 450; x += 25) {
      expect(fresh(x, front(0, x) + 30)).toBeLessThan(0)
      for (let y = front(0, x) - 10; y > -700; y -= 25) expect(reshapeStorholm(x, y, 5000, -20)[1]).toBeGreaterThan(0)
    }
    expect(fresh(0, 1000)).toBeGreaterThan(0)
  })

  it('leaves the river below it, and everything further away, as it was', () => {
    expect(reshapeStorholm(-950, 700, 5000, -20)[1]).toBe(-20)
    expect(reshapeStorholm(2000, 0, 5000, 77)).toEqual([5000, 77])
  })

  it('runs into that river without land in between', () => {
    // The river goes to the southwest from here.
    for (let x = -700; x < -400; x += 10) expect(reshapeStorholm(x, 560, 5000, -20)[1]).toBeLessThan(0)
  })
})
