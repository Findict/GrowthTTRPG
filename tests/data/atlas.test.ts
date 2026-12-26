import { expect, it } from 'vitest'
import { findAtlasPlace, PLACES } from '@/data/atlas'
import { childrenOf, FACES, tilePath, type Tile } from '@/logic/atlas/healpix'
import { LEVELS } from '@/logic/atlas/tiles'
import { findNote } from '@/logic/rules/rulesDocs'

it('the atlas has every region, once', () => {
  const regions = PLACES.filter(({ kind }) => kind === 'region').map(({ name }) => name)
  expect(regions.sort()).toEqual(
    ['Axon Norte', 'Axon Sud', 'Byrria', 'Harland', 'Highlands', 'Junggo', 'Lamia', 'Manchin', 'Marland', 'Norge', 'Socco', 'Symbia'],
  )
  expect(new Set(PLACES.map(({ id }) => id)).size).toBe(PLACES.length)
})

it.each(PLACES)('$name is on the globe, in a place and with a note that exist', (place) => {
  expect(Math.abs(place.lat)).toBeLessThanOrEqual(90)
  expect(Math.abs(place.lon)).toBeLessThanOrEqual(180)
  expect(place.id).toMatch(/^[a-z-]+$/)
  expect(place.summary).not.toBe('')
  if (place.in) expect(findAtlasPlace(place.in)).toBeDefined()
  if (place.note) expect(findNote(place.note)).toBeDefined()
})

it('every image of the globe has been made', () => {
  const made = Object.keys(import.meta.glob('/public/atlas/tiles/**/*.png', { query: '?url' })).map((file) => file.replace('/public/atlas/tiles/', ''))
  let level: Tile[] = Array.from({ length: FACES }, (_, face) => ({ level: 0, face, x: 0, y: 0 }))
  const wanted: string[] = []
  for (let n = 0; n < LEVELS; n++, level = level.flatMap(childrenOf)) wanted.push(...level.map(tilePath))
  expect(made.sort()).toEqual(wanted.sort())
})
