import { expect, it } from 'vitest'
import { CULTURES, culturesIn, DETAILS, findAtlasPlace, PATHS, PLACE_ICONS, PLACES, SETTLEMENTS } from '@/data/atlas'
import { childrenOf, detailTiles, FACES, KM_PER_DEGREE, tilePath, type Tile } from '@/logic/atlas/healpix'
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
  if (place.kind === 'city' || place.kind === 'village') {
    expect(place.size).toBeGreaterThan(0)
    expect(['orian', 'harland', 'village', 'storholm']).toContain(place.style)
  }
  // Only these have a pin for it, and then always one.
  const hasPin = ['city', 'village', 'place'].includes(place.kind)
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

const kmBetween = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * KM_PER_DEGREE

it.each(PATHS)('$name goes through all of its places, in order', ({ id, through, line, bridges }) => {
  let last = -1
  for (const stop of through) {
    const other = PATHS.find(({ id }) => id === stop)
    if (other) {
      expect(other.line.some((point) => kmBetween(point, line[line.length - 1]) < 0.03)).toBe(true)
      continue
    }
    const place = typeof stop === 'string' ? findAtlasPlace(stop) : { lat: stop[0], lon: stop[1] }
    expect(place).toBeDefined()
    // If not: run "npm run atlas -- --paths".
    const at = line.findIndex((point, n) => n > last && kmBetween(point, [place!.lat, place!.lon]) < 0.03)
    expect(at).toBeGreaterThan(last)
    last = at
  }
  if (id === 'sword-path') expect(bridges.length).toBeGreaterThan(3)
  for (const [from, to] of bridges) expect(kmBetween(from, to)).toBeLessThan(0.8)
})

it('the villages of Sword Valley differ in size, and not all are on the main road', () => {
  const villages = PLACES.filter(({ kind }) => kind === 'village')
  expect(new Set(villages.map(({ size }) => size)).size).toBe(villages.length)
  const [main] = PATHS.filter(({ surface }) => surface === 'stone')
  const away = villages.filter(({ lat, lon }) => Math.min(...main.line.map((point) => kmBetween(point, [lat, lon]))) > 1)
  expect(away.length).toBeGreaterThan(3)
  expect(villages.filter(({ layout }) => layout === 'river').length).toBeGreaterThan(1)
})

it('the road to Storholm is a major one: of stone, and wider than the others', () => {
  const road = PATHS.find(({ id }) => id === 'storholm-road')!
  expect(road.surface).toBe('stone')
  expect(road.wide).toBeGreaterThan(8)
})

it('every farm and hamlet is out of the villages', () => {
  expect(SETTLEMENTS.length).toBeGreaterThan(30)
  for (const { lat, lon } of SETTLEMENTS) {
    for (const village of PLACES.filter(({ kind }) => kind === 'village')) expect(kmBetween([lat, lon], [village.lat, village.lon])).toBeGreaterThan(village.size! / 2)
  }
})

it('every image of the globe has been made', () => {
  const made = Object.keys(import.meta.glob('/public/atlas/*/**/*.{jpg,png}', { query: '?url' })).map((file) => file.replace('/public/atlas/', ''))
  let level: Tile[] = Array.from({ length: FACES }, (_, face) => ({ level: 0, face, x: 0, y: 0 }))
  const wanted: string[] = []
  for (let n = 0; n < LEVELS; n++, level = level.flatMap(childrenOf)) wanted.push(...level.map(tilePath))
  for (const { outline, around, along } of DETAILS) expect(outline ?? around ?? along).toBeDefined()
  wanted.push(...detailTiles(DETAILS, LEVELS).map(tilePath))
  expect(made.sort()).toEqual(wanted.flatMap((path) => [`tiles/${path}.jpg`, ...(Number(path.split('/')[0]) < OVERLAY_LEVELS ? [`cultures/${path}.png`] : [])]).sort())
})
