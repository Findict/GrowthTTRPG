import { describe, expect, it } from 'vitest'
import { GAME_WEAPONS } from '@/data/weapons'
import { ALL_ARMOR, ignoredArmor, isLoadable, loads, loweredArmor, needsLoading, throwingSet, thrownBy } from '@/logic/character/cardText'

// What the app reads from the words on a card.

const cardNamed = (name: string) => GAME_WEAPONS.find((card) => card.name === name)!
const actions = GAME_WEAPONS.flatMap((card) => card.actions.map((action) => ({ ...action, name: `${card.name}: ${action.name}` })))

describe('armor on a card', () => {
  it('is ignored for as much as it says', () => {
    expect(ignoredArmor('Hit, ignores 2 armor, and they lose their highest unspent die')).toBe(2)
    expect(ignoredArmor('Hit, ignores all armor')).toBe(ALL_ARMOR)
    expect(ignoredArmor('Hit')).toBe(0)
  })

  it("is read from every one of the game's cards that says something about it", () => {
    for (const { name, effect } of actions)
      if (/armor/i.test(effect)) expect(ignoredArmor(effect) + loweredArmor(effect), name).toBeGreaterThan(0)
  })

  it('counts less after a Dent or a Sunder', () => {
    const lowers = actions.filter(({ effect }) => loweredArmor(effect)).map(({ name, effect }) => [name, loweredArmor(effect)])
    expect(lowers).toEqual([['Battle axe: Sunder', 2], ['Mace: Dent', 1]])
  })
})

describe('a crossbow', () => {
  it('is the only card of the game that has to be loaded', () => {
    expect(GAME_WEAPONS.filter(isLoadable).map(({ name }) => name)).toEqual(['Crossbow'])
  })

  it('loads with its reloads, and has to be loaded for everything else', () => {
    for (const { name, effect } of cardNamed('Crossbow').actions) expect([loads(effect), needsLoading(effect)], name).toEqual(/reload/i.test(name) ? [true, false] : [false, true])
  })
})

describe('things to throw', () => {
  it('are a belt of four knives, and an attack says how many it throws', () => {
    expect(throwingSet(cardNamed('Throwing knives'))).toEqual({ count: 4, one: 'knife' })
    expect(cardNamed('Throwing knives').actions.map(({ effect }) => thrownBy(effect))).toEqual([1, 1, 2, 1, 4, 1])
  })

  it("aren't a card that uses up something from the inventory, or nothing", () => {
    expect(GAME_WEAPONS.filter(throwingSet).map(({ name }) => name)).toEqual(['Throwing knives'])
  })
})
