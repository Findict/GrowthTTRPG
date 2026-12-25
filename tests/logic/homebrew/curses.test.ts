import { expect, it } from 'vitest'
import { describeCasting, GAME_SPELLS, readSpell } from '@/data/spells'
import { Entry } from '@/data/load'
import { readStrike, strikeText } from '@/logic/character/play'
import { entryProblems } from '@/logic/homebrew/homebrew'
import { trait } from '../../make'

// Spells that put a curse on someone: a trait with the Curse flag.

const hex = (curse: string) => ({
  id: GAME_SPELLS[0].id, name: 'Hex', group: 'Mixed', needs: { 'Fire magic': 2 }, damage: null, range: 10,
  save: { stat: 'Charisma' }, curse, concentration: false, description: 'A bad day.',
})

it('says which curse it puts on someone', () => {
  const spell = readSpell(new Entry('test', hex(trait('Slowed'))))
  expect(spell.curse).toBe(trait('Slowed'))
  expect(describeCasting(spell)).toContain('curse: Slowed')
  expect(GAME_SPELLS.every(({ curse }) => curse === null)).toBe(true)
})

it('has to be a trait that is a curse', () => {
  expect(entryProblems('spells', hex(trait('Slowed')))).toEqual([])
  expect(entryProblems('spells', hex(trait('Lucky')))).toEqual(["its curse isn't there, or isn't a curse: Lucky"])
})

it('goes along with the attack to the GM', () => {
  const strike = { roll: 2, damage: null, save: { stat: 'Charisma', modifier: -8, half: false }, curse: trait('Slowed') }
  const read = readStrike(JSON.parse(JSON.stringify(strike)))!
  expect(read.curse).toBe(trait('Slowed'))
  expect(strikeText(read)).toContain('curse: Slowed')
  expect(readStrike({ ...strike, curse: 'no id' })).not.toHaveProperty('curse')
})
