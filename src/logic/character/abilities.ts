import type { ActionType, RolledDie, RollRequirement, Weapon } from '@/types'
import { unlockedActions } from '@/data/weapons'
import { closingName } from './play'
import { payOptions, shortText, targetOf, unspentOf, type LeftDie } from './paying'
import type { Condition, SevereWound } from './wounds'

// What anyone in a fight can do, characters and enemies alike (Rules/Combat): what's the same for both, and whether their
// dice can pay for it. The Play tab (components/character/play/playAbilities) and the enemies (logic/encounters/fight) each
// add what's only theirs, and say it in their own words.

export interface BaseAbility {
  key: string
  name: string
  type: ActionType
  /** Left out: any die will do, and it adds what it shows. */
  roll?: RollRequirement
  perTurn: number | 'unlimited'
  /** The roll has to be hit exactly: more doesn't count (a dodge). */
  exact?: boolean
  /** Keeping this severe wound closed. Dice that don't reach the roll keep it partly closed. */
  wound?: SevereWound
}

const ANY_DIE: RollRequirement = { dice: 'single', min: 1 }

/** Spend any die to move further: it adds what it shows. */
export const MOVE = { key: 'anyone/Move', name: 'Move', type: 'action', perTurn: 'unlimited' } as const satisfies BaseAbility

/** Their roll exactly, dice added together if you like. */
export const DODGE = {
  key: 'anyone/Dodge',
  name: 'Dodge',
  type: 'reaction',
  roll: { dice: 'combined', opponentPlus: 0 },
  exact: true,
  perTurn: 'unlimited',
} as const satisfies BaseAbility

/** While down: a Medicine check per die. Pass, and the wound goes down by what the die shows. */
export const RECOVER = {
  key: 'anyone/Recover',
  name: 'Recover',
  type: 'action',
  roll: ANY_DIE,
  perTurn: 'unlimited',
} as const satisfies BaseAbility

/** The same check, on someone else. For one of them: its key, a slash and their id. */
export const TREAT = {
  key: 'anyone/Treat',
  name: 'Treat a wound',
  type: 'action',
  roll: ANY_DIE,
  perTurn: 'unlimited',
} as const satisfies BaseAbility

/**
 * Keeping a severe wound closed: dice adding up to at least its severity. Fewer keep it partly closed, and more can go on
 * it later in the turn. `open`: how much of it still is.
 */
export const closeWound = (condition: Condition, wound: SevereWound, open: number) =>
  ({
    key: `wound/${wound.id}`,
    name: closingName(condition, wound),
    type: 'action',
    roll: { dice: 'combined', min: open },
    perTurn: 'unlimited',
    wound,
  }) as const satisfies BaseAbility

/** What a proficiency at this level unlocks on a card, by the key it's used under. */
export const cardActions = (card: Weapon, level: number) =>
  unlockedActions(card, level).map((action) => ({ key: `${card.id}/${action.name}`, action }))

/** Closing a wound: every way to close all of it, and then each die that closes only part. */
function closingOptions(dice: readonly LeftDie[], open: number): { options: number[][]; usable: number[] } {
  const all = payOptions(dice, { dice: 'combined' }, open)
  const parts = payOptions(dice.filter((die) => die.value < open), { dice: 'single' }, 1)
  return { options: [...all.options, ...parts.options.reverse()], usable: [...new Set([...all.usable, ...parts.usable])] }
}

export type WaysToPay =
  /** `options`: each way to pay. `usable`: every die that could. `left`: how often it can still be used, or null. */
  | { kind: 'ready'; options: number[][]; usable: number[]; left: number | null }
  /** Used as often as it can be this turn. */
  | { kind: 'used'; text: string }
  /** It depends on their roll, and that isn't known. */
  | { kind: 'their-roll' }
  | { kind: 'short'; text: string }

/** Whether the dice left this turn can pay for it, and how. Once they're rolled: before that, nothing can. */
export function waysToPay(
  { key, roll, perTurn, exact, wound }: BaseAbility,
  { rolled, uses }: { rolled: readonly RolledDie[]; uses: Record<string, number> },
  theirRoll: number | null,
): WaysToPay {
  const left = perTurn === 'unlimited' ? null : perTurn - (uses[key] ?? 0)
  if (wound && (roll?.min ?? 0) <= 0) return { kind: 'used', text: 'Closed for this turn' }
  if (left !== null && left <= 0) return { kind: 'used', text: `Used ${perTurn}× this turn` }
  const dice = unspentOf(rolled)
  if (!roll) {
    // It matters which die: each one is a way of its own, also when two show the same.
    const each = dice.map((die) => [die.index])
    return each.length ? { kind: 'ready', options: each, usable: each.flat(), left } : { kind: 'short', text: 'No dice left' }
  }
  const target = targetOf(roll, theirRoll)
  if (target === null) return { kind: 'their-roll' }
  const { options, usable } = wound ? closingOptions(dice, target) : payOptions(dice, roll, target, exact)
  return options.length ? { kind: 'ready', options, usable, left } : { kind: 'short', text: shortText(roll, target, exact ?? false) }
}
