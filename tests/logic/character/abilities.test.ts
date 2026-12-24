import { describe, expect, it } from 'vitest'
import type { RolledDie } from '@/types'
import { closeWound, DODGE, MOVE, waysToPay, type BaseAbility } from '@/logic/character/abilities'
import { freshCondition } from '@/logic/character/wounds'

// Paying for abilities with a turn's dice (Rules/Combat/_Combat and Defending/Dodging), the same for characters and enemies.

const attack: BaseAbility = { key: 'sword/Attack', name: 'Attack', type: 'action', roll: { dice: 'single', min: 4 }, perTurn: 'unlimited' }
const heavy: BaseAbility = { key: 'sword/Heavy', name: 'Heavy', type: 'action', roll: { dice: 'combined', min: 4 }, perTurn: 1 }
const parry: BaseAbility = { key: 'sword/Parry', name: 'Parry', type: 'reaction', roll: { dice: 'combined', opponentPlus: 1 }, perTurn: 'unlimited' }

/** The ways to pay, as what the dice show. A die given as text is spent already. */
function pay(ability: BaseAbility, dice: (number | string)[], theirRoll: number | null = null, uses: Record<string, number> = {}) {
  const rolled: RolledDie[] = dice.map((value) => ({ size: 6, value: Number(value), bonus: false, spent: typeof value === 'string' }))
  const ways = waysToPay(ability, { rolled, uses }, theirRoll)
  return ways.kind === 'ready' ? ways.options.map((option) => option.map((index) => rolled[index].value)) : ways.kind
}

describe('one die', () => {
  it('has to reach the number by itself: exactly counts', () => {
    expect(pay(attack, [4, 3, 6])).toEqual([[4], [6]])
    expect(pay(attack, [3, 3])).toBe('short')
  })

  it('can only be used once a turn', () => {
    expect(pay(attack, ['6', 5])).toEqual([[5]])
    expect(pay(attack, ['6'])).toBe('short')
  })
})

describe('dice added together', () => {
  it('are offered cheapest first, without dice to spare', () => {
    expect(pay(heavy, [2, 3, 6])).toEqual([[2, 3], [6]])
  })

  it('that show the same count as one way', () => {
    expect(pay(heavy, [2, 2, 2])).toEqual([[2, 2]])
  })
})

describe('defending', () => {
  it('waits for their roll', () => {
    expect(pay(parry, [6])).toBe('their-roll')
    expect(pay(DODGE, [6])).toBe('their-roll')
  })

  it('with a parry has to beat their roll', () => {
    expect(pay(parry, [2], 2)).toBe('short')
    expect(pay(parry, [3], 2)).toEqual([[3]])
  })

  it('with a dodge has to hit their roll exactly', () => {
    expect(pay(DODGE, [5], 5)).toEqual([[5]])
    expect(pay(DODGE, [2, 3], 5)).toEqual([[2, 3]])
    expect(pay(DODGE, [6], 5)).toBe('short')
  })
})

describe('limits', () => {
  it('stop an ability used as often as its card says', () => {
    expect(pay(heavy, [6], null, { [heavy.key]: 1 })).toBe('used')
    expect(pay(attack, [6], null, { [attack.key]: 5 })).toEqual([[6]])
  })
})

it('moving takes any die, and each is a choice of its own', () => {
  expect(pay(MOVE, [1, 1, 5])).toEqual([[1], [1], [5]])
  expect(pay(MOVE, ['5'])).toBe('short')
})

it('a severe wound takes dice adding up to its severity, or any fewer to close it partly', () => {
  const wound = { id: 1, severity: 3 }
  const close = (open: number) => closeWound({ ...freshCondition(0), severe: [wound] }, wound, open)
  expect(pay(close(3), [2, 1])).toEqual([[2, 1], [2], [1]])
  expect(pay(close(3), [2])).toEqual([[2]])
  expect(pay(close(3), [4])).toEqual([[4]])
  // A 2 went on it already: more can go on what's left.
  expect(pay(close(1), [1], null, { [close(1).key]: 1 })).toEqual([[1]])
  expect(pay(close(0), [6])).toBe('used')
})
