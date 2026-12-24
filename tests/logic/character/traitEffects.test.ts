import { describe, expect, it } from 'vitest'
import { GAME_SPELLS } from '@/data/spells'
import { GAME_TRAITS } from '@/data/traits'
import { freshMarks } from '@/logic/character/marks'
import { extraDamage, fumbles, heldBack, isFire, movementOf, mustFlee, TRAITS } from '@/logic/character/traitEffects'
import { trait } from '../../make'

const has = (...names: string[]) => ({ traits: names.map(trait) })
const marks = (more = {}) => ({ ...freshMarks(), ...more })
const spellNamed = (name: string) => GAME_SPELLS.find((spell) => spell.name === name)!

it("are all traits of the game", () => {
  for (const id of Object.values(TRAITS)) expect(GAME_TRAITS.some((other) => other.id === id)).toBe(true)
})

describe('Pyromaniac', () => {
  it('deals 2 more with fire, also when it is mixed with something else', () => {
    expect(GAME_SPELLS.filter((spell) => isFire(spell) && spell.damage !== null).map(({ name }) => name)).toEqual(['Fireball', 'Wall of flame', 'Steam cloud'])
    expect(extraDamage(has('Pyromaniac'), marks(), spellNamed('Fireball'))).toBe(2)
    expect(extraDamage(has('Pyromaniac'), marks(), spellNamed('Lightning'))).toBe(0)
    expect(extraDamage(has('Pyromaniac'), marks())).toBe(0)
  })
})

describe('Battle Fury', () => {
  it('starts with taking damage: 2 more, and no defending', () => {
    const fury = has('Battle Fury')
    expect([extraDamage(fury, marks()), heldBack(fury, marks(), { defends: true })]).toEqual([0, null])
    expect(extraDamage(fury, marks({ hurt: true }))).toBe(2)
    expect(heldBack(fury, marks({ hurt: true }), { defends: true })).toMatch(/can't defend/)
    expect(heldBack(fury, marks({ hurt: true }), { attacks: true })).toBeNull()
  })
})

describe('Pacifist', () => {
  it("can't attack until they or an ally were hit", () => {
    const pacifist = has('Pacifist')
    expect(heldBack(pacifist, marks(), { attacks: true })).toMatch(/Pacifist/)
    expect(heldBack(pacifist, marks(), { defends: true })).toBeNull()
    expect(heldBack(pacifist, marks({ hurt: true }), { attacks: true })).toBeNull()
    expect(heldBack(pacifist, marks(), { attacks: true }, true)).toBeNull()
  })
})

describe('Coward', () => {
  it('spends the next die on moving away once attacked, and only the first time', () => {
    const coward = has('Coward')
    const attacked = marks({ attacked: true })
    expect([mustFlee(coward, marks()), mustFlee(coward, attacked), mustFlee(coward, marks({ attacked: true, fled: true }))]).toEqual([false, true, false])
    expect(heldBack(coward, attacked, { defends: true })).toMatch(/Coward/)
    expect(heldBack(coward, attacked, { moves: true })).toBeNull()
    expect(heldBack(coward, attacked, { attacks: true, free: true })).toBeNull()
  })
})

it('Butterfingers only count dice that were rolled: not one that holds a spell', () => {
  const one = { size: 4, value: 1, spent: false, bonus: false } as const
  expect(fumbles(has('Butterfingers'), [one, one])).toBe(true)
  expect(fumbles(has('Butterfingers'), [one, { ...one, locked: true }])).toBe(false)
  expect(fumbles(has(), [one, one])).toBe(false)
})

it('Slowed moves at half speed, rounded down', () => {
  expect([movementOf(has('Slowed'), 9), movementOf(has(), 9)]).toEqual([4, 9])
})
