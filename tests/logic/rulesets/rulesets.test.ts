import { describe, expect, it } from 'vitest'
import { toUsedHomebrew } from '@/logic/homebrew/homebrew'
import { aCharacter, trait, weapon } from '../../make'
import { idFromName } from '@/data/ids'
import { fitFor, readRuleset, rulesetFor, STANDARD_RULESET } from '@/logic/rulesets/rulesets'
import { DEFAULT_TRAIT_RULES } from '@/logic/rulesets/traitRules'

// Whether a character was made with the right rules goes by the ruleset's hash.

const settings = { startingLevels: 2, traits: DEFAULT_TRAIT_RULES }
const brave = { name: 'Brave', rarity: 'common', description: 'Not afraid.', effects: '+1 Strength', mods: { Strength: 1 } }
const calm = { name: 'Calm', rarity: 'common', description: 'Never in a hurry.', effects: '+1 Charisma', mods: { Charisma: 1 } }
const withTraits = (...traits: object[]) => toUsedHomebrew({ name: 'Mine', traits })
const hashWith = (...traits: object[]) => rulesetFor('Any', settings, withTraits(...traits)).hash

describe('the hash', () => {
  it('of the Standard ruleset stays the same: characters are tagged with it', () => {
    // Changing the default levels or trait draft changes it. Drafts made before then keep the old hash, so they no longer
    // count as made with the Standard rules: decide what happens to them before updating this.
    expect(STANDARD_RULESET.hash).toBe('e4916c10e1315435ac99e3175a42cbf59dafe05b8838f181dceb7fec72bfdb3f')
  })

  it("doesn't depend on the name, the order things were written in, or their ids", () => {
    const hash = hashWith(brave, calm)
    expect(rulesetFor('Other', settings, withTraits(brave, calm)).hash).toBe(hash)
    expect(hashWith(calm, brave)).toBe(hash)
    expect(hashWith({ ...brave, id: '11111111-1111-4111-8111-111111111111' }, calm)).toBe(hash)
  })

  it('changes with anything that changes how a character is made', () => {
    const hashes = [
      STANDARD_RULESET.hash,
      hashWith(brave),
      hashWith({ ...brave, mods: { Strength: 2 } }),
      rulesetFor('', { ...settings, startingLevels: 3 }, null).hash,
      rulesetFor('', { ...settings, traits: { ...DEFAULT_TRAIT_RULES, pick: 4 } }, null).hash,
    ]
    expect(new Set(hashes).size).toBe(hashes.length)
  })

  it("doesn't count what players can't start with, or numbers the draft mode doesn't use", () => {
    expect(hashWith({ ...brave, flags: ['obtainable'] })).toBe(STANDARD_RULESET.hash)
    expect(rulesetFor('', { ...settings, traits: { ...DEFAULT_TRAIT_RULES, pickFromAll: 9 } }, null).hash).toBe(STANDARD_RULESET.hash)
  })

  it('is the same after a trip through a file', () => {
    const ruleset = rulesetFor('Mine', { startingLevels: 5, traits: DEFAULT_TRAIT_RULES }, withTraits(brave, calm))
    expect(readRuleset(JSON.parse(JSON.stringify(ruleset)))).toEqual(ruleset)
    expect(readRuleset({ name: 'No rules' })).toBeNull()
  })
})

describe('a character in a campaign with other data', () => {
  it("loses what the campaign doesn't have, and says what", () => {
    const unknown = idFromName('traits', 'Brave')
    const { character, removed } = fitFor(aCharacter({ traits: [trait('Lucky'), unknown], weapon: weapon('Mace') }), null, { [unknown]: 'Brave' })
    expect(character).toMatchObject({ traits: [trait('Lucky')], weapon: weapon('Mace') })
    expect(removed).toMatchObject({ traits: ['Brave'], weapons: [] })
  })

  it("keeps what's called the same there, under the campaign's id", () => {
    const theirs = '22222222-2222-4222-8222-222222222222'
    const mine = '33333333-3333-4333-8333-333333333333' as ReturnType<typeof trait>
    const { character, removed } = fitFor(aCharacter({ traits: [mine] }), withTraits({ ...brave, id: theirs }), { [mine]: 'Brave' })
    expect(character.traits).toEqual([theirs])
    expect(removed.traits).toEqual([])
  })
})
