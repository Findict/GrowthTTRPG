import { expect, it } from 'vitest'
import { isMain, numbersFor, readHeights, type HeightLine } from '@/logic/atlas/heights'

const size = { width: 1000, height: 700 }

it('a line of equal height is read from its steps', () => {
  expect(readHeights([[400, 1250, -300, -50, 25, 0, 100]])).toEqual([
    { metres: 400, line: [{ lat: 12.5, lon: -3 }, { lat: 12, lon: -2.75 }, { lat: 12, lon: -1.75 }] },
  ])
  expect([200, 800, 1000, 1200, 2000].filter(isMain)).toEqual([1000, 2000])
})

it('lines have numbers up close, not on top of each other or on the far side', () => {
  const along = (metres: number, lat: number, from: number): HeightLine => ({ metres, line: Array.from({ length: 200 }, (_, n) => ({ lat, lon: from + n / 10 })) })
  const lines = [along(1000, 0, -10), along(1000, 0.1, -10), along(200, 3, -10), along(2000, 0, 170)]
  expect(numbersFor(lines, { lat: 0, lon: 0, altitude: 2 }, size)).toEqual([])
  const near = numbersFor(lines, { lat: 0, lon: 0, altitude: 0.4 }, size)
  expect(near.length).toBeGreaterThan(1)
  expect(new Set(near.map(({ metres }) => metres))).toEqual(new Set([1000]))
  for (const a of near) for (const b of near) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(100)
  expect(numbersFor(lines, { lat: 3, lon: 0, altitude: 0.15 }, size).map(({ metres }) => metres)).toContain(200)
})
