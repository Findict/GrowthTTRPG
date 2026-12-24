import { describe, expect, it } from 'vitest'
import { aCharacter, trait, weapon } from '../../make'
import { addExperience, computeSheet, equippedCards, freshCopy } from '@/logic/character/character'

describe("a character's numbers", () => {
  it('start with the species, and can say where they come from', () => {
    const sheet = computeSheet(aCharacter({ extraPoints: { Strength: 2 } }))
    expect(sheet).toMatchObject({ health: 12, movement: 4 })
    expect(sheet.stats.Strength).toBe(5)
    expect(sheet.sources.Strength.map(({ amount, kind }) => [amount, kind])).toEqual([[3, 'base'], [2, 'add']])
  })

  it('stop at 20 for a proficiency', () => {
    expect(computeSheet(aCharacter({ extraPoints: { Swords: 50 } })).proficiencies.Swords).toBe(20)
  })

  it('are held at what a trait fixes them at, whatever else adds to them', () => {
    const sheet = computeSheet(aCharacter({ traits: [trait('Open Book')], extraPoints: { Deception: 5 } }))
    expect(sheet.proficiencies.Deception).toBe(0)
  })

  it("don't take extra points for magic values", () => {
    const points = computeSheet(aCharacter({ extraPoints: { 'Blue magic': 5 } }))
    expect(points.magic).toEqual(computeSheet(aCharacter()).magic)
  })

  it('have 2 more Unarmed when made without a weapon, but not from putting it away in play', () => {
    const unarmed = (more: Parameters<typeof aCharacter>[0]) => computeSheet(aCharacter(more)).proficiencies.Unarmed
    const armed = unarmed({ weapon: weapon('Short sword') })
    expect(unarmed({})).toBe(armed + 2)
    expect(unarmed({ startGear: { weapon: weapon('Short sword'), shield: null, armor: null } })).toBe(armed)
  })
})

describe('experience', () => {
  it('raises a proficiency as often as it reaches, and keeps the rest', () => {
    const character = aCharacter({ weapon: weapon('Short sword') })
    const { Swords } = computeSheet(character).proficiencies
    const needed = (Swords + 1) * 10 + (Swords + 2) * 10
    expect(addExperience(character, 'Swords', needed + 3)).toBe(2)
    expect(computeSheet(character).proficiencies.Swords).toBe(Swords + 2)
    expect(character.experience?.Swords).toBe(3)
  })

  it('adds up over several times', () => {
    const character = aCharacter({ extraPoints: { Swords: 1 } })
    const { Swords } = computeSheet(character).proficiencies
    expect(addExperience(character, 'Swords', (Swords + 1) * 10 - 1)).toBe(0)
    expect(addExperience(character, 'Swords', 1)).toBe(1)
  })

  it('stops at 20', () => {
    const character = aCharacter({ extraPoints: { Swords: 20 } })
    expect(addExperience(character, 'Swords', 5000)).toBe(0)
    expect(character.experience?.Swords).toBe(0)
  })
})

describe('what they fight with', () => {
  const names = (...of: Parameters<typeof equippedCards>) => equippedCards(...of).map((card) => card.name)

  it('is a weapon, with a shield only next to a 1-hand one', () => {
    const shield = weapon('Basic shield')
    expect(names(aCharacter({ weapon: weapon('Short sword'), shield }))).toEqual(['Short sword', 'Basic shield'])
    expect(names(aCharacter({ weapon: weapon('Greatsword'), shield }))).toEqual(['Greatsword'])
  })

  it('is their fists without one: dropping it keeps the shield, sheathing puts it away too', () => {
    const character = aCharacter({ weapon: weapon('Short sword'), shield: weapon('Basic shield') })
    expect(names(character, 'dropped')).toEqual(['Fists', 'Basic shield'])
    expect(names(character, 'sheathed')).toEqual(['Fists'])
  })
})

it('a new character from one in play has nothing it got in play', () => {
  const played = aCharacter({
    traits: [trait('Lucky'), trait('Slowed')],
    givenTraits: [trait('Slowed')],
    gained: { Swords: 3 },
    experience: { Swords: 7 },
    campaign: { id: 'c', name: 'Myrria' },
    inventory: [],
  })
  const copy = freshCopy(played)
  expect(copy.id).not.toBe(played.id)
  expect(copy.traits).toEqual([trait('Lucky')])
  for (const key of ['gained', 'experience', 'campaign', 'inventory', 'givenTraits']) expect(copy).not.toHaveProperty(key)
})
