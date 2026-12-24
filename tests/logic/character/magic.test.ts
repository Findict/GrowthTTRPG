import { expect, it } from 'vitest'
import { addCharge, concentrationHit, type HeldSpell } from '@/logic/character/magic'
import { spell } from '../../make'

// The examples are the ones in Rules/Combat/Casting Spells.

const held = (value: number): HeldSpell => ({ id: 1, spell: spell('Stone skin'), value, size: 6, dieIndex: null })

it('charging adds what the die shows, up to the magic value: the rest is lost', () => {
  expect(addCharge(0, 4, 6)).toEqual({ to: 4, lost: 0 })
  expect(addCharge(4, 3, 6)).toEqual({ to: 6, lost: 1 })
})

it('charging never takes charge away, also when the magic value went down', () => {
  expect(addCharge(6, 2, 4)).toEqual({ to: 6, lost: 2 })
})

it('a hit breaks a held spell only with a roll higher than its die, and otherwise wears it down', () => {
  expect(concentrationHit(held(5), 4)).toMatchObject({ broken: false, to: 4 })
  expect(concentrationHit(held(5), 5).broken).toBe(false)
  expect(concentrationHit(held(4), 6).broken).toBe(true)
  expect(concentrationHit(held(1), 1)).toMatchObject({ broken: false, to: 1 })
})
