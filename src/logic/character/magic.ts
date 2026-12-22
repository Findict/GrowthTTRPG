import type { DieSize, EntryId, MagicColor } from '@/types'

// Charging and concentration (Rules/Combat/Casting Spells).

/** A concentration spell being held. Its locked die keeps its number from turn to turn. */
export interface HeldSpell {
  id: number
  spell: EntryId<'spells'>
  /** What the locked die shows now: it goes down 1 with each hit that doesn't break the spell. */
  value: number
  size: DieSize
  /** This turn's die it's locked in, by index. Set again at the start of every turn; null when not rolled yet. */
  dieIndex: number | null
}

export interface MagicState {
  /** Charge held, by colour. It stays until it's used, also from one turn to the next. */
  charge: Record<MagicColor, number>
  held: HeldSpell[]
}

export const freshMagic = (): MagicState => ({ charge: { green: 0, blue: 0, yellow: 0, black: 0 }, held: [] })

/** A die spent on charging adds what it shows, up to the most you can hold (your magic value). The rest is lost. */
export function addCharge(have: number, die: number, max: number): { to: number; lost: number } {
  const to = Math.max(have, Math.min(max, have + die))
  return { to, lost: have + die - to }
}

/**
 * A hit while holding a spell. An attack whose roll is higher than the locked die breaks it.
 * Otherwise the die goes down by 1, but not below 1.
 */
export function concentrationHit(held: HeldSpell, theirRoll: number): { broken: boolean; from: number; to: number } {
  if (theirRoll > held.value) return { broken: true, from: held.value, to: held.value }
  return { broken: false, from: held.value, to: Math.max(1, held.value - 1) }
}
