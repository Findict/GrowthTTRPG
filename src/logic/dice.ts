import { DIE_COST, DIE_SIZES, MAX_DICE } from '../data/rules'
import type { DieSize, RollRequirement } from '../types'

/** Levels the dice cost together. */
export function diceCost(dice: DieSize[]): number {
  return dice.reduce((sum, die) => sum + DIE_COST[die], 0)
}

export function canAddDie(dice: DieSize[], levels: number): boolean {
  return dice.length < MAX_DICE && diceCost(dice) + 1 <= levels
}

export function canUpgrade(dice: DieSize[], index: number, levels: number): boolean {
  return dice[index] !== 12 && diceCost(dice) + 1 <= levels
}

export function stepUp(die: DieSize): DieSize {
  return DIE_SIZES[Math.min(DIE_SIZES.indexOf(die) + 1, DIE_SIZES.length - 1)]
}

/** One size down, or null for a d4 (which goes away). */
export function stepDown(die: DieSize): DieSize | null {
  const index = DIE_SIZES.indexOf(die)
  return index > 0 ? DIE_SIZES[index - 1] : null
}

/** E.g. "1d6 + 2d4". */
export function describeDice(dice: DieSize[]): string {
  if (dice.length === 0) return 'no dice'
  const counts = new Map<DieSize, number>()
  for (const die of [...dice].sort((a, b) => b - a)) counts.set(die, (counts.get(die) ?? 0) + 1)
  return [...counts].map(([size, count]) => `${count}d${size}`).join(' + ')
}

export function rollDie(size: DieSize): number {
  return Math.floor(Math.random() * size) + 1
}

/** A d20, for checks. */
export function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1
}

/**
 * Whether the unspent dice can pay for a roll. Matching is succeeding.
 * Returns null when it depends on an opponent's roll that isn't known.
 */
export function canPay(
  roll: RollRequirement,
  unspent: number[],
  opponentRoll: number | null,
): boolean | null {
  const target =
    roll.opponentPlus !== undefined
      ? opponentRoll === null
        ? null
        : opponentRoll + roll.opponentPlus
      : (roll.min ?? null)
  if (target === null) return null
  if (unspent.length === 0) return false
  if (roll.dice === 'single') return Math.max(...unspent) >= target
  return unspent.reduce((sum, value) => sum + value, 0) >= target
}

/** The roll as it's written on a card, e.g. "🎲 2+", "🎲🎲 their roll +1" or "🎲🎲 their roll". */
export function describeRoll(roll: RollRequirement): string {
  const icon = roll.dice === 'single' ? '🎲' : '🎲🎲'
  if (roll.opponentPlus === undefined) return `${icon} ${roll.min}+`
  return roll.opponentPlus === 0 ? `${icon} their roll` : `${icon} their roll +${roll.opponentPlus}`
}
