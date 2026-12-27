import { expect, it } from 'vitest'
import { CULTURES, culturesIn, DETAILS, findAtlasPlace, PLACE_ICONS, PLACES } from '@/data/atlas'
import { childrenOf, detailTiles, FACES, tilePath, type Tile } from '@/logic/atlas/healpix'
import { LEVELS, OVERLAY_LEVELS } from '@/logic/atlas/tiles'
import { findNote } from '@/logic/rules/rulesDocs'

it('the atlas has every region, once', () => {
  const regions = PLACES.filter(({ kind }) => kind === 'region').map(({ name }) => name)
  expect(regions.sort()).toEqual(
    ['Axon Norte', 'Axon Sud', 'Byrria', 'Harland', 'Highlands', 'Junggo', 'Lamia', 'Manchin', 'Marland', 'Norge', 'Socco', 'Symbia', 'The Arctic Front'],
  )
  const ids = [...PLACES, ...CULTURES].map(({ id }) => id)
  expect(new Set(ids).size).toBe(ids.length)
})

it.each(PLACES)('$name is on the globe, in a place and with a note that exist', (place) => {
  expect(Math.abs(place.lat)).toBeLessThanOrEqual(90)
  expect(Math.abs(place.lon)).toBeLessThanOrEqual(180)
  expect(place.id).toMatch(/^[a-z-]+$/)
  expect(place.summary).not.toBe('')
  if (place.kind === 'city') {
    expect(place.size).toBeGreaterThan(0)
    expect(['orian', 'harland']).toContain(place.style)
  }
  // Only cities and places have a pin for it, and then always one.
  const hasPin = place.kind === 'city' || place.kind === 'place'
  expect(hasPin ? PLACE_ICONS.includes(place.icon!) : place.icon === undefined).toBe(true)
  if (place.in) expect(findAtlasPlace(place.in)).toBeDefined()
  if (place.note) expect(findNote(place.note)).toBeDefined()
})

it.each(CULTURES)('$name live in regions that exist, with a species from the rules or none', (culture) => {
  expect(culture.color).toMatch(/^#[0-9a-f]{6}$/)
  expect(Object.keys(culture.lives).length).toBeGreaterThan(0)
  for (const [id, percent] of Object.entries(culture.lives)) {
    expect(findAtlasPlace(id)?.kind).toBe('region')
    expect(percent).toBeGreaterThan(0)
  }
  expect(Boolean(culture.species)).toBe(Boolean(culture.note))
  if (culture.note) expect(findNote(culture.note)).toBeDefined()
})

it('every region is shared out among its cultures, except the Arctic Front', () => {
  for (const region of PLACES.filter(({ kind }) => kind === 'region')) {
    const total = culturesIn(region).reduce((sum, { lives }) => sum + lives[region.id], 0)
    if (region.id === 'arctic-front') expect(total).toBe(0)
    else expect(Math.abs(total - 100)).toBeLessThanOrEqual(3)
  }
})

it("a continent has its regions' cultures, once", () => {
  const names = culturesIn(findAtlasPlace('axon')!).map(({ name }) => name)
  expect([...names].sort()).toEqual(['Dirabun', 'Dolon', 'Harlic', 'Maral', 'Razadra', 'Somruch', 'Stuik'])
})

it('every image of the globe has been made', () => {
  const made = Object.keys(import.meta.glob('/public/atlas/*/**/*.{jpg,png}', { query: '?url' })).map((file) => file.replace('/public/atlas/', ''))
  let level: Tile[] = Array.from({ length: FACES }, (_, face) => ({ level: 0, face, x: 0, y: 0 }))
  const wanted: string[] = []
  for (let n = 0; n < LEVELS; n++, level = level.flatMap(childrenOf)) wanted.push(...level.map(tilePath))
  for (const { outline, around } of DETAILS) expect(outline ?? around).toBeDefined()
  wanted.push(...detailTiles(DETAILS, LEVELS).map(tilePath))
  expect(made.sort()).toEqual(wanted.flatMap((path) => [`tiles/${path}.jpg`, ...(Number(path.split('/')[0]) < OVERLAY_LEVELS ? [`cultures/${path}.png`] : [])]).sort())
})
