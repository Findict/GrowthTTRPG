import { describe, expect, it } from 'vitest'
import { aCharacter, item, weapon } from '../../make'
import type { Thing } from '@/types'
import { addThing, countOf, equip, inventoryOf, isTooHeavy, kitsOf, putAway, readInventory, takeThing, weightOf } from '@/logic/character/inventory'

// What a character has (Rules/Equipment/Inventory). Nothing may get lost or doubled on the way.

const card = (name: string): Thing => ({ kind: 'weapons', id: weapon(name) })
const arrows: Thing = { kind: 'items', id: item('Arrow') }
const inPlay = (more: Parameters<typeof aCharacter>[0] = {}) =>
  aCharacter({ campaign: { id: 'c', name: 'Myrria' }, inventory: [], ...more })

it('everyone starts with three medical kits, and a bow comes with arrows', () => {
  const archer = aCharacter({ weapon: weapon('Longbow') })
  expect(kitsOf(archer).map(({ kit, count }) => [kit.medicine, count])).toEqual([[3, 2], [10, 1]])
  expect(countOf(archer, arrows)).toBe(20)
  expect(countOf(aCharacter(), arrows)).toBe(0)
})

describe('adding and taking', () => {
  it('counts the same thing together', () => {
    const character = inPlay()
    addThing(character, arrows, 5)
    addThing(character, arrows, 2)
    expect(character.inventory).toEqual([{ ...arrows, count: 7 }])
  })

  it('takes all of it or nothing', () => {
    const character = inPlay({ inventory: [{ ...arrows, count: 3 } as never] })
    expect(takeThing(character, arrows, 4)).toBe(false)
    expect(countOf(character, arrows)).toBe(3)
    expect(takeThing(character, arrows, 3)).toBe(true)
    expect(character.inventory).toEqual([])
  })

  it('takes the one they hold when there is none in the inventory', () => {
    const character = inPlay({ weapon: weapon('Short sword') })
    expect(takeThing(character, card('Short sword'), 2)).toBe(false)
    expect(takeThing(character, card('Short sword'))).toBe(true)
    expect(character.weapon).toBeNull()
    expect(takeThing(character, card('Short sword'))).toBe(false)
  })
})

describe('equipping', () => {
  it('swaps with what was there', () => {
    const character = inPlay({ weapon: weapon('Short sword') })
    addThing(character, card('Mace'))
    expect(equip(character, card('Mace'))).toBe(true)
    expect(character.weapon).toBe(weapon('Mace'))
    expect(character.inventory).toEqual([{ ...card('Short sword'), count: 1 }])
  })

  it('a 2-hand weapon puts the shield away, and leaves no room for one', () => {
    const character = inPlay({ weapon: weapon('Short sword'), shield: weapon('Basic shield') })
    addThing(character, card('Greatsword'))
    const weight = weightOf(character)
    expect(equip(character, card('Greatsword'))).toBe(true)
    expect(character.shield).toBeNull()
    expect(countOf(character, card('Basic shield'))).toBe(1)
    expect(equip(character, card('Basic shield'))).toBe(false)
    expect(weightOf(character)).toBe(weight)
  })

  it("needs them to have it, and isn't for things to carry", () => {
    const character = inPlay({ inventory: [{ ...arrows, count: 1 } as never] })
    expect(equip(character, card('Mace'))).toBe(false)
    expect(equip(character, arrows)).toBe(false)
    expect(countOf(character, arrows)).toBe(1)
  })

  it('in play, remembers what they started with', () => {
    const character = inPlay({ weapon: weapon('Short sword') })
    putAway(character, 'weapon')
    expect(character.startGear?.weapon).toBe(weapon('Short sword'))
  })
})

it('weight counts what they hold and all they carry', () => {
  const character = inPlay({ weapon: weapon('Greatsword') })
  addThing(character, { kind: 'items', id: item('Rope') }, 3)
  expect(weightOf(character)).toBe(5)
  expect([isTooHeavy(1, 0), isTooHeavy(1, 1), isTooHeavy(0, -2)]).toEqual([true, false, false])
})

it('from another browser, only real things come through', () => {
  const sent = [{ ...arrows, count: 2.4 }, { ...arrows, count: -5 }, { kind: 'items', id: 'nonsense' }, { kind: 'other', name: ' ' }, null, 7]
  expect(readInventory(sent, { weapon: null }).map(({ count }) => count)).toEqual([2, 1])
  // Saved before there were inventories: what they'd start with.
  expect(readInventory(undefined, { weapon: null })).toEqual(inventoryOf(aCharacter()))
})
