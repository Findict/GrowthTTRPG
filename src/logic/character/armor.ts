import { ARMOR_LEAVES } from '@/data/rules'
import type { Armor } from '@/types'

// What armor does (Rules/Combat/Defending/Armor): each point takes 1 off the damage of an attack that hits, but at least
// 1 gets through. Spells aren't attacks with a weapon: armor doesn't stop them.

/** What an attack does to armor, besides its damage. Spells ignore all of it. */
export interface AgainstArmor {
  /** Points that don't count against it. */
  ignores?: number
  /** Points the armor counts less after it, for the rest of the fight. */
  lowers?: number
}

/** The points left after what the fight did to it. */
export const armorLeft = (points: number, less: number) => Math.max(0, points - less)

/** What gets through. */
export function throughArmor(damage: number, points: number, { ignores = 0 }: AgainstArmor = {}): number {
  const stops = Math.max(0, points - ignores)
  return stops > 0 ? Math.min(damage, Math.max(ARMOR_LEAVES, damage - stops)) : damage
}

/** ", armor stops 2", after what a hit did. Empty when it stopped nothing. */
export const armorText = (damage: number, through: number) => (through < damage ? `armor stops ${damage - through}` : '')

/** Heavy armor is too heavy to dodge in. */
export const canDodgeIn = (armor: Pick<Armor, 'type'> | null) => armor?.type !== 'heavy'
