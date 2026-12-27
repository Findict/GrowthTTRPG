import { describe, expect, it } from 'vitest'
import { between, drag, FITS, MAX_ALTITUDE, MIN_ALTITUDE, placeAt, project, zoom, type View } from '@/logic/atlas/camera'

const size = { width: 1000, height: 700 }
const view: View = { lat: 20, lon: 170, altitude: 1 }

describe('looking at the globe', () => {
  it('puts the middle of the view in the middle of the screen', () => {
    const at = project(view, size, view)!
    expect(at.x).toBeCloseTo(500)
    expect(at.y).toBeCloseTo(350)
  })

  it('has north up and east to the right', () => {
    expect(project(view, size, { lat: 30, lon: 170 })!.y).toBeLessThan(350)
    // Over the edge of the map: 175° west is east of 170° east.
    expect(project(view, size, { lat: 20, lon: -175 })!.x).toBeGreaterThan(500)
  })

  it('finds the place at a point on the screen', () => {
    const place = { lat: 5, lon: -170 }
    const { x, y } = project(view, size, place)!
    const found = placeAt(view, size, x, y)!
    expect(found.lat).toBeCloseTo(place.lat, 5)
    expect(found.lon).toBeCloseTo(place.lon, 5)
  })

  it("doesn't show the far side, or find places next to the globe", () => {
    expect(project(view, size, { lat: -20, lon: -10 })).toBeNull()
    expect(placeAt({ ...view, altitude: FITS }, size, 5, 5)).toBeNull()
  })

  it('fits the whole globe on a screen of any shape', () => {
    for (const shape of [size, { width: 375, height: 700 }]) {
      const far = { ...view, altitude: FITS }
      const middle = { x: shape.width / 2, y: shape.height / 2 }
      const edge = Math.min(middle.x, middle.y)
      expect(placeAt(far, shape, middle.x + edge * 0.7, middle.y)).not.toBeNull()
      expect(placeAt(far, shape, middle.x + edge, middle.y)).toBeNull()
    }
  })

  it('sees more of the globe from further away, at the same size', () => {
    const middle = { lat: 0, lon: 0 }
    // How far around the globe the last visible place is, and how far from the middle of the screen.
    const edge = (altitude: number) => {
      let lon = 0
      while (project({ ...middle, altitude }, size, { lat: 0, lon: lon + 0.1 })) lon += 0.1
      return { lon, x: project({ ...middle, altitude }, size, { lat: 0, lon })!.x }
    }
    const [near, far] = [edge(FITS), edge(MAX_ALTITUDE)]
    expect(near.lon).toBeLessThan(75)
    expect(far.lon).toBeGreaterThan(87)
    expect(Math.abs(far.x - near.x)).toBeLessThan(2)
  })
})

describe('moving', () => {
  it('keeps the ground under the pointer when dragging', () => {
    const [from, to] = [{ x: 450, y: 300 }, { x: 560, y: 380 }]
    const held = placeAt(view, size, from.x, from.y)!
    const at = project(drag(view, size, from, to), size, held)!
    expect(Math.hypot(at.x - to.x, at.y - to.y)).toBeLessThan(2)
  })

  it('keeps the ground under the pointer when zooming', () => {
    const at = { x: 620, y: 300 }
    const held = placeAt(view, size, at.x, at.y)!
    const closer = zoom(view, size, 1.5, at)
    expect(closer.altitude).toBeCloseTo(1 / 1.5)
    const after = project(closer, size, held)!
    expect(Math.hypot(after.x - at.x, after.y - at.y)).toBeLessThan(2)
  })

  it('stops at the closest and the furthest', () => {
    expect(zoom(view, size, 1000).altitude).toBe(MIN_ALTITUDE)
    expect(zoom(view, size, 0.001).altitude).toBe(MAX_ALTITUDE)
  })

  it('goes closer where there are closer images, and stays there next to them', () => {
    const close = zoom(view, size, 1000, undefined, 0.01)
    expect(close.altitude).toBe(0.01)
    expect(zoom(close, size, 2).altitude).toBe(0.01)
    expect(zoom(close, size, 0.5).altitude).toBeCloseTo(0.02)
  })

  it('never goes over a pole', () => {
    let next: View = { ...view, lat: 80 }
    for (let n = 0; n < 20; n++) next = drag(next, size, { x: 500, y: 200 }, { x: 500, y: 600 })
    expect(next.lat).toBeLessThanOrEqual(85)
  })

  it('flies the short way around', () => {
    const to = { lat: 20, lon: -170, altitude: 1 }
    expect(Math.abs(between(view, to, 0.5).lon)).toBeCloseTo(180)
    const end = between(view, to, 1)
    expect(end.lon).toBeCloseTo(-170)
    expect(end.altitude).toBeCloseTo(1)
  })
})
