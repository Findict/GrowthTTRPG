import { describe, expect, it } from 'vitest'
import { audit, carved, crossesItself, drain, halfOf, VALLEY, waterOf, type Basin, type River } from '../../../scripts/atlas/rivers.ts'

const WIDE = 120
const HIGH = 100
const cells = (at: (x: number, y: number) => number) => Float32Array.from({ length: WIDE * HIGH }, (_, i) => at(i % WIDE, Math.floor(i / WIDE)))

/** Land that goes up to the east from a sea in the west, with a valley in the middle. */
function basin(change: Partial<Basin> = {}, hollow = 0): Basin {
  const up = cells((x, y) => (x < 8 ? 0 : x * 0.15 + Math.abs(y - 50) * 0.3 - Math.max(0, 9 - Math.hypot(x - 70, y - 50)) * hollow))
  return {
    width: WIDE,
    height: HIGH,
    finer: 1,
    up,
    rain: new Float32Array(up.length).fill(1),
    isSea: Uint8Array.from(up, (_, i) => (i % WIDE < 8 ? 1 : 0)),
    lakeOf: new Uint8Array(up.length),
    courses: [],
    lakeAt: () => true,
    avoid: () => 0,
    enoughAt: () => 75,
    gorgeAt: () => 900,
    freeAt: () => 1,
    fallFrom: () => 1e9,
    ...change,
  }
}
const isSea = (x: number) => x < 9
const ends = ({ points }: River) => [points[0], points[points.length - 1]]

describe('rivers', () => {
  it('run down to the sea, wider and wider', () => {
    const { rivers } = drain(basin())
    expect(rivers.length).toBeGreaterThan(0)
    expect(audit(rivers, isSea).wrong).toEqual([])
    const [longest] = rivers
    const [from, to] = ends(longest)
    expect(longest.into).toBe('sea')
    expect(from.x).toBeGreaterThan(to.x)
    expect(from.level).toBeGreaterThan(to.level)
    expect(to.half).toBeGreaterThanOrEqual(from.half)
  })

  it('of the map stay where they are, but never go up', () => {
    // Over a ridge at 60.
    const land = basin({ courses: [Array.from({ length: 80 }, (_, n): [number, number, number] => [85 - n, 40, 0.1])] })
    for (let y = 0; y < HIGH; y++) land.up[y * WIDE + 60] += 4
    const { rivers } = drain(land)
    const main = rivers.find(({ isMain }) => isMain)!
    expect(ends(main)[0].x).toBeGreaterThan(75)
    expect(audit(rivers, isSea).wrong).toEqual([])
  })

  it('of the map begin behind what is too high to get through', () => {
    const land = basin({ gorgeAt: () => 100, courses: [Array.from({ length: 80 }, (_, n): [number, number, number] => [85 - n, 40, 0.1])] })
    for (let y = 0; y < HIGH; y++) land.up[y * WIDE + 60] += 30
    const main = drain(land).rivers.find(({ isMain }) => isMain)!
    expect(ends(main)[0].x).toBeLessThan(61)
  })

  it('without the loops the map gives them', () => {
    const loop: [number, number, number][] = Array.from({ length: 40 }, (_, n) => [50 + Math.sin(n / 6.4) * 8, 42 - Math.cos(n / 6.4) * 8 + 8, 0.1])
    const course = [...Array.from({ length: 30 }, (_, n): [number, number, number] => [80 - n, 42, 0.1]), ...loop, ...Array.from({ length: 46 }, (_, n): [number, number, number] => [50 - n, 42, 0.1])]
    const { rivers } = drain(basin({ courses: [course], freeAt: () => 0 }))
    for (const { points } of rivers) expect(crossesItself(points)).toBe(false)
    expect(audit(rivers, isSea).wrong).toEqual([])
  })

  it('have bends over flat land, and fewer where they can not', () => {
    const long = (freeAt: () => number) => {
      const course: [number, number, number][] = [Array.from({ length: 90 }, (_, n): [number, number, number] => [95 - n, 50, 0.3])][0]
      const [main] = drain(basin({ courses: [course], freeAt })).rivers
      return main.points.reduce((sum, { x, y }, n) => sum + (n ? Math.hypot(x - main.points[n - 1].x, y - main.points[n - 1].y) : 0), 0)
    }
    expect(long(() => 1)).toBeGreaterThan(long(() => 0) * 1.05)
  })

  it('have falls where they come down a lot', () => {
    const land = basin({ fallFrom: () => 60 })
    for (let i = 0; i < land.up.length; i++) if (i % WIDE > 50) land.up[i] += 9
    const { rivers, falls } = drain(land)
    expect(falls.length).toBeGreaterThan(0)
    // To the west, right at the step.
    const [fall] = [...falls].sort((a, b) => b.drop - a.drop)
    expect(Math.abs(fall.x - 50)).toBeLessThan(3)
    expect(fall.east).toBeLessThan(0)
    expect(audit(rivers, isSea).wrong).toEqual([])
  })
})

it('a lake has one way out, and nothing in it is higher than that', () => {
  const { rivers, lakes } = drain(basin({}, 0.8))
  expect(lakes).toHaveLength(1)
  const xs = lakes[0].map(([x]) => x)
  const out = rivers.filter(({ points }) => points.some(({ x }) => x < Math.min(...xs) - 1) && points.some(({ x, y }) => x > Math.min(...xs) - 2 && Math.abs(y - 50) < 12))
  expect(out).toHaveLength(1)
  expect(audit(rivers, (x) => isSea(x) || (x > Math.min(...xs) - 2 && x < Math.max(...xs) + 2)).wrong).toEqual([])
  expect(drain(basin({ lakeAt: () => false }, 0.8)).lakes).toHaveLength(0)
})

it('the audit sees what is wrong', () => {
  const river = (points: [number, number, number][], into: River['into'] = 'sea'): River => ({ isMain: true, into, points: points.map(([x, y, level]) => ({ x, y, half: 0.1, level })) })
  const wrongs = (...rivers: River[]) => audit(rivers, isSea).wrong.join()
  expect(wrongs(river([[20, 5, 3], [10, 5, 1], [5, 5, 0]]))).toBe('')
  expect(wrongs(river([[20, 5, 3], [10, 5, 4], [5, 5, 0]]))).toContain('goes up')
  expect(wrongs(river([[20, 5, 3], [15, 5, 1]]))).toContain('reach the water')
  expect(wrongs(river([[20, 5, 3], [10, 5, 1], [5, 5, 0]]), river([[12, 2, 3], [12, 8, 2], [5, 8, 0]]))).toContain('crosses another')
  expect(wrongs(river([[20, 5, 3], [10, 5, 1], [5, 5, 0]]), river([[12, 2, 3], [12, 3, 2]], 'river'))).toContain('nowhere')
  expect(wrongs(river([[20, 5, 3], [12, 5, 2], [5, 5, 2]]), river([[12, 2, 3], [12, 5, 0]], 'river'))).toContain('runs up')
})

it('the land around a river goes up from the water', () => {
  for (const up of [4, 25]) {
    let last = 2
    for (let away = 0; away <= VALLEY; away += 0.1) {
      const height = carved(up, 2, away)
      expect(height).toBeGreaterThanOrEqual(last - 1e-9)
      last = height
    }
    expect(carved(up, 2, 0)).toBe(2)
    expect(carved(up, 2, VALLEY)).toBe(up)
  }
})

describe('a large river over low land', () => {
  // Flat along the coast, and a lot of rain.
  const { rivers } = drain(basin({ up: cells((x, y) => (x < 8 ? 0 : x * 0.03 + Math.abs(y - 50) * 0.05)), rain: new Float32Array(WIDE * HIGH).fill(12), courses: [Array.from({ length: 100 }, (_, n): [number, number, number] => [105 - n, 50, 0.3])] }))
  const arms = rivers.filter(({ isArm }) => isArm)

  it('splits up into arms that all get to the sea', () => {
    expect(arms.length).toBeGreaterThanOrEqual(2)
    for (const { into } of arms) expect(into).toBe('sea')
    expect(audit(rivers, isSea).wrong).toEqual([])
  })

  it('and all of those together have as much water as there was', () => {
    const main = rivers.find(({ isMain, isArm }) => isMain && !isArm)!
    const before = Math.max(...main.points.map(({ half }) => waterOf(half)))
    const after = [main, ...arms].reduce((sum, { points }) => sum + waterOf(points[points.length - 1].half), 0)
    // The few streams that join on the way are extra.
    expect(after / before).toBeGreaterThan(0.95)
    expect(after / before).toBeLessThan(1.25)
  })
})

it('more water makes a river wider, but not by as much', () => {
  expect(waterOf(halfOf(500))).toBeCloseTo(500)
  expect(halfOf(20000) / halfOf(200)).toBeGreaterThan(10)
  expect(halfOf(20000) / halfOf(200)).toBeLessThan(40)
})
