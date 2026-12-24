import { describe, expect, it } from 'vitest'
import { GAME_FILES, HOMEBREW_KINDS } from '@/logic/homebrew/homebrew'
import { isId } from '@/data/ids'
import { DATA_PROBLEMS, readEntries } from '@/data/load'
import { readSpell } from '@/data/spells'

// The game's own data files (data/json). The app shows mistakes in them at the top of the page: here they stop the tests.

it('have no mistakes', () => {
  expect(DATA_PROBLEMS).toEqual([])
})

it.each(HOMEBREW_KINDS)('every entry has an id of its own: $file', ({ kind }) => {
  const ids = GAME_FILES[kind].map(({ id }) => id)
  expect(ids.every(isId)).toBe(true)
  expect(new Set(ids).size).toBe(ids.length)
})

describe('an entry with a mistake', () => {
  const good = { id: '11111111-1111-4111-8111-111111111111', name: 'Spark', group: 'Blue magic', needs: { 'Fire magic': 2 }, damage: 1, description: 'A spark.' }
  const read = (...entries: unknown[]) => readEntries('spells.json', entries, readSpell)

  it('is left out, and the rest still loads', () => {
    const { list, problems } = read({ ...good, damage: 'lots' }, null, good)
    expect(list.map(({ name }) => name)).toEqual(['Spark'])
    expect(problems).toHaveLength(2)
  })

  it('that only is a typo is kept, and pointed out', () => {
    const { list, problems } = read({ ...good, damgae: 3 })
    expect(list).toHaveLength(1)
    expect(problems[0]).toContain('"damgae"')
  })
})
