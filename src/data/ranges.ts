import type { SpellRange, WeaponRange } from '@/types'

// How far things reach, in meters (Rules/Equipment/Weapons#Range). A step, as in "pushes them a step back", is one meter.

export const STEP_METERS = 1

export const WEAPON_RANGES: { range: WeaponRange; meters: number; means: string }[] = [
  { range: 'close', meters: 1, means: 'Someone right next to you' },
  { range: 'reach', meters: 2, means: 'One step further: past an ally, or someone moving in' },
  { range: 'short', meters: 10, means: 'Across a room or a small clearing' },
  { range: 'long', meters: 30, means: 'As far as you can see clearly' },
]

/** Spells have the same ones, and two of their own. */
export const SPELL_RANGES: readonly SpellRange[] = ['self', 'touch', ...WEAPON_RANGES.map(({ range }) => range)]

export const metersOf = (range: WeaponRange) => WEAPON_RANGES.find((other) => other.range === range)!.meters

/** "reach (2 m)", "touch", "yourself" */
export function describeRange(range: SpellRange): string {
  if (range === 'self') return 'yourself'
  return range === 'touch' ? 'touch' : `${range} (${metersOf(range)} m)`
}

/** What a range means, for a title. */
export const rangeTitle = (range: WeaponRange) => WEAPON_RANGES.find((other) => other.range === range)!.means
