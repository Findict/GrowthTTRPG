import { describe, expect, it } from 'vitest'
import { project } from '@/logic/atlas/camera'
import { distanceKm, distanceText, halfway, legsOf, lineOnScreen, travelText } from '@/logic/atlas/measure'

const size = { width: 1000, height: 700 }
const walk = { name: 'On foot', kmPerDay: 30, hoursPerDay: 8 }

describe('distances', () => {
  it('follow the scale of the map: 4,000 km around the globe', () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 90 })).toBeCloseTo(4000 / 4)
    expect(distanceKm({ lat: 90, lon: 0 }, { lat: -90, lon: 50 })).toBeCloseTo(4000 / 2)
  })
  it('go the short way, over the pole and past 180°', () => {
    expect(distanceKm({ lat: 80, lon: 0 }, { lat: 80, lon: 180 })).toBeCloseTo((4000 / 360) * 20)
    expect(distanceKm({ lat: 0, lon: 179 }, { lat: 0, lon: -179 })).toBeCloseTo((4000 / 360) * 2)
  })
  it('are precise in a city', () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 0.0001 })).toBeCloseTo(0.0011111, 6)
  })
  it('add up over the points', () => {
    const [a, b] = [{ lat: 10, lon: 10 }, { lat: 30, lon: 50 }]
    const legs = legsOf([a, halfway(a, b), b])
    expect(legs[0]).toBeCloseTo(legs[1])
    expect(legs[0] + legs[1]).toBeCloseTo(distanceKm(a, b))
    expect(legsOf([a])).toEqual([])
  })
})

it('are written with as much detail as makes sense', () => {
  expect([0, 0.123, 0.997, 4.56, 9.97, 1234.5].map(distanceText)).toEqual(['0 m', '120 m', '1 km', '4.6 km', '10 km', '1,235 km'])
  expect([0, 0.1, 2, 3.75, 13, 30, 75, 3000].map((km) => travelText(km, walk))).toEqual([
    '0 minutes', '2 minutes', '30 minutes', '1 hour', '3.5 hours', '1 day', '2.5 days', '100 days',
  ])
})

describe('the line on the screen', () => {
  const [from, to] = [{ lat: 10, lon: -20 }, { lat: 20, lon: 40 }]
  it('goes from one point to the other', () => {
    const view = { lat: 10, lon: 10, altitude: 2 }
    const lines = lineOnScreen(view, size, from, to)
    expect(lines).toHaveLength(1)
    expect(lines[0][0]).toEqual(project(view, size, from))
    expect(lines[0].at(-1)).toEqual(project(view, size, to))
  })
  it('is there close by, with both ends far away', () => {
    const lines = lineOnScreen({ ...halfway(from, to), altitude: 0.0003 }, size, from, to)
    expect(lines).toHaveLength(1)
    expect(lines[0].length).toBeLessThan(200)
    // Through the middle of the screen.
    const away = lines[0].slice(1).map((b, i) => {
      const a = lines[0][i]
      const t = Math.min(1, Math.max(0, ((500 - a.x) * (b.x - a.x) + (350 - a.y) * (b.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y) ** 2))
      return Math.hypot(a.x + (b.x - a.x) * t - 500, a.y + (b.y - a.y) * t - 350)
    })
    expect(Math.min(...away)).toBeLessThan(1.5)
  })
  it("isn't there on the other side of the globe", () => {
    expect(lineOnScreen({ lat: -15, lon: -170, altitude: 1 }, size, from, to)).toEqual([])
  })
})
