import { describe, expect, it } from 'vitest'
import { every, type Degrees, type Ground } from '../../../scripts/atlas/roads'
import { settle } from '../../../scripts/atlas/settle'

const KM = 11.1
/** A river from north to south, 0.3 km wide and 2 km east of the road. */
const survey = (_lat: number, lon: number): Ground => ({ high: 100, dry: Math.min(3.5, Math.abs(lon * KM - 2) - 0.15) })
const road: Degrees[] = [[0, 0], [8, 0]]
const village = { lat: 4, lon: 0, size: 0.6 }
const found = settle([road], [village], survey, KM)
const kmBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot(a.lat - b.lat, a.lon - b.lon) * KM

describe('where people live outside of the villages', () => {
  it('is the same every time, with everything in it', () => {
    expect(settle([road], [village], survey, KM)).toEqual(found)
    expect(new Set(found.map(({ style }) => style))).toEqual(new Set(['farm', 'hamlet', 'fishers', 'mill', 'lodge']))
    expect(new Set(found.map(({ id }) => id)).size).toBe(found.length)
  })

  it('is dry, out of the village and off the road', () => {
    for (const place of found) {
      expect(survey(place.lat, place.lon).dry).toBeGreaterThan(0.02)
      expect(kmBetween(place, village)).toBeGreaterThan(0.7)
      expect(Math.abs(place.lon) * KM).toBeGreaterThan(0.04)
    }
  })

  it('is on the water for fishers and mills', () => {
    for (const { lat, lon } of found.filter(({ style }) => style === 'fishers' || style === 'mill')) expect(survey(lat, lon).dry).toBeLessThan(0.08)
  })

  it('is not at even distances', () => {
    const nearest = found.map((place) => Math.min(...found.filter((other) => other !== place).map((other) => kmBetween(place, other))))
    expect(Math.max(...nearest)).toBeGreaterThan(Math.min(...nearest) * 3)
    const away = found.map(({ lon }) => Math.abs(lon) * KM)
    expect(Math.max(...away)).toBeGreaterThan(1.5)
    expect(Math.min(...away)).toBeLessThan(0.4)
  })

  it('has a track to the road that stays dry, or none', () => {
    const tracks = found.flatMap(({ track }) => (track ? [track] : []))
    expect(tracks.length).toBeGreaterThan(10)
    for (const track of tracks) {
      for (const [lat, lon] of every(track, 0.01)) expect(survey(lat, lon).dry).toBeGreaterThan(0)
      expect(Math.abs(track[track.length - 1][1]) * KM).toBeLessThan(0.05)
    }
  })
})
