import { describe, expect, it } from 'vitest'
import { GAME_TRAITS, isDraft } from '@/data/traits'
import { checkedTraitRules, countByRarity, DEFAULT_TRAIT_RULES, drawTraits, estimateByRarity, TRAIT_MODES, type TraitRules } from '@/logic/rulesets/traitRules'

// The draft modes (Rules/Characters/Character Creation), with the game's own traits.

const pool = GAME_TRAITS.filter(isDraft)
const rules = (more: Partial<TraitRules>): TraitRules => ({ ...DEFAULT_TRAIT_RULES, ...more })

describe('a draw', () => {
  it.each(TRAIT_MODES)('never has the same trait twice: $label', ({ mode }) => {
    for (let i = 0; i < 50; i++) {
      const drawn = drawTraits(rules({ mode }), pool)
      expect(new Set(drawn).size).toBe(drawn.length)
    }
  })

  it('has as many as the rules say, or all there are', () => {
    expect(drawTraits(rules({ mode: 'random-draft', draw: 10 }), pool)).toHaveLength(10)
    expect(drawTraits(rules({ mode: 'random-draw', randomCount: 30 }), pool.slice(0, 4))).toHaveLength(4)
  })

  it('has as many of each rarity as the rules say', () => {
    const wanted = { common: 4, uncommon: 2, rare: 0, epic: 0, legendary: 0 }
    expect(countByRarity(drawTraits(rules({ mode: 'rarity-draw', rarityDraw: wanted }), pool))).toEqual(wanted)
  })

  it('never has a rarity with a chance of 0', () => {
    const chances = { common: 0, uncommon: 5, rare: 0, epic: 0, legendary: 0 }
    const drawn = drawTraits(rules({ mode: 'random-draft', draw: 30, chances }), pool)
    expect(drawn.length).toBeGreaterThan(0)
    expect(drawn.every(({ rarity }) => rarity === 'uncommon')).toBe(true)
  })

  it('in total random goes by each trait on its own', () => {
    const all = { common: 100, uncommon: 0, rare: 0, epic: 0, legendary: 0 }
    expect(drawTraits(rules({ mode: 'total-random', chances: all }), pool)).toEqual(pool.filter(({ rarity }) => rarity === 'common'))
  })
})

it('an estimate is the same every time, and adds up to the draw', () => {
  const estimate = estimateByRarity(DEFAULT_TRAIT_RULES, pool)
  expect(estimateByRarity(DEFAULT_TRAIT_RULES, pool)).toEqual(estimate)
  expect(Object.values(estimate).reduce((a, b) => a + b)).toBeCloseTo(DEFAULT_TRAIT_RULES.draw)
})

describe('rules from an older save or another browser', () => {
  it('are made sensible', () => {
    expect(checkedTraitRules({ mode: 'nonsense', draw: 5000, pick: -2, chances: { common: 250 } })).toMatchObject({
      mode: 'random-draft', draw: 30, pick: 0, chances: { common: 100, uncommon: DEFAULT_TRAIT_RULES.chances.uncommon },
    })
    expect(checkedTraitRules(null)).toEqual(DEFAULT_TRAIT_RULES)
  })

  it('never let players pick more than they draw', () => {
    expect(checkedTraitRules({ draw: 2, pick: 5 }).pick).toBe(2)
  })

  it('keep the numbers from before there were draft modes', () => {
    expect(checkedTraitRules(undefined, { traitDraw: 7, traitPick: 2 })).toMatchObject({ mode: 'random-draft', draw: 7, pick: 2 })
  })
})
