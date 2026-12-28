import { describe, expect, it } from 'vitest'
import { bridgesOf, easiest, every, layPath, meeting, roadsIn, withBridges, type Ground } from '../../../scripts/atlas/roads'
import type { Point } from '../../../scripts/atlas/terrain'

const long = (line: Point[]) => line.slice(1).reduce((sum, [x, y], n) => sum + Math.hypot(x - line[n][0], y - line[n][1]), 0)
const flat: Ground = { high: 100, dry: 3 }
/** A river from north to south at 5 km east, 0.4 km wide, and only 0.1 km at 2 km north. */
const river = (x: number, y: number): Ground => ({ high: 100, dry: Math.abs(x - 5) - (Math.abs(y + 2) < 0.4 ? 0.05 : 0.2) })

describe('finding a way', () => {
  it('is nearly straight over flat land', () => {
    const way = easiest([0, 0], [6, 0], () => flat)
    expect(way[0]).toEqual([0, 0])
    expect(way[way.length - 1][0]).toBeCloseTo(6, 1)
    expect(long(way)).toBeLessThan(6.8)
  })

  it('goes around a mountain', () => {
    const top = (x: number, y: number) => 900 * Math.max(0, 1 - Math.hypot(x - 3, y) / 1.5)
    const way = easiest([0, 0], [6, 0], (x, y) => ({ high: top(x, y), dry: 3 }))
    expect(Math.max(...way.map(([x, y]) => top(x, y)))).toBeLessThan(300)
  })

  it('crosses a river where it is narrow, with one straight bridge', () => {
    const { line, bridges } = withBridges(easiest([2, 0], [8, 0], river), (x, y) => river(x, y).dry)
    expect(bridges).toHaveLength(1)
    const [[ax, ay], [bx, by]] = bridges[0]
    expect(Math.abs(ay + 2)).toBeLessThan(0.45)
    expect(Math.hypot(bx - ax, by - ay)).toBeLessThan(0.35)
    // Dry on both sides, and nothing else of the path is in the water.
    for (const [x, y] of line) expect(river(x, y).dry).toBeGreaterThan(0)
  })

  it('puts points at the same distance from each other', () => {
    const points = every([[0, 0], [1, 0], [1, 1.05]], 0.5)
    expect(points.slice(0, 5)).toEqual([[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1]])
  })
})

describe('along a path', () => {
  const KM = 11.1
  // In degrees: water between 0.45 and 0.47 east.
  const survey = (_lat: number, lon: number): Ground => ({ high: 100, dry: (Math.abs(lon - 0.46) - 0.01) * KM })
  const village = { lat: 0, lon: 0, size: 0.6 }
  const path = { id: 'test', surface: 'stone' as const, ...layPath([[0, 0], [0.1, 1.5]], survey, KM) }

  it('are bridges, of stone on a stone road', () => {
    expect(path.line[0]).toEqual([0, 0])
    expect(bridgesOf(path, KM).map(({ style }) => style)).toEqual(['stonebridge'])
    expect(bridgesOf({ ...path, surface: 'dirt' }, KM).map(({ style }) => style)).toEqual(['bridge'])
  })

  it('another path meets it on this side of the water', () => {
    // Straight across, the far side would be a bit nearer.
    const line: [number, number][] = [[-0.2, 0.3], [0.05, 0.3], [0.05, 0.4], [0.07, 0.52], [0.07, 0.6]]
    const at = meeting([0.09, 0.445], line, survey, KM)
    expect(line).toContainEqual(at)
    expect(at[1]).toBe(0.4)
  })

  it('a village only gets the part of it that is close', () => {
    const [road, ...others] = roadsIn(village, [path], KM)
    expect(others).toHaveLength(0)
    expect(road[0]).toEqual([0, 0])
    expect(roadsIn({ lat: 5, lon: 5, size: 0.6 }, [path], KM)).toEqual([])
  })
})
