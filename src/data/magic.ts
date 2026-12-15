import type { MagicColor, MagicName, Spell } from '../types'

// The four magic values (Rules/Characters/Stats#Magic values): like stats, and each is the most charge you can hold in
// that colour (Rules/Combat/Casting Spells). On the sheet: a diamond of diamonds, green on top, blue left, yellow
// right, black at the bottom.

export interface MagicValue {
  name: MagicName
  color: MagicColor
  /** E.g. "Green". */
  short: string
  /** Its place in the diamond. */
  place: 'top' | 'left' | 'right' | 'bottom'
}

export const MAGIC_VALUES: MagicValue[] = [
  { name: 'Green magic', color: 'green', short: 'Green', place: 'top' },
  { name: 'Blue magic', color: 'blue', short: 'Blue', place: 'left' },
  { name: 'Yellow magic', color: 'yellow', short: 'Yellow', place: 'right' },
  { name: 'Black magic', color: 'black', short: 'Black', place: 'bottom' },
]

export const MAGIC_NAMES: MagicName[] = MAGIC_VALUES.map((value) => value.name)

export const isMagicName = (name: string): name is MagicName => (MAGIC_NAMES as string[]).includes(name)

export function magicOf(color: MagicColor): MagicValue {
  return MAGIC_VALUES.find((value) => value.color === color) ?? MAGIC_VALUES[1]
}

/** The colour a spell is cast with: green and yellow spells their own, every kind of blue magic (and mixed) blue. */
export function spellColor(spell: Spell): MagicColor {
  if ('Green magic' in spell.needs) return 'green'
  if ('Yellow magic' in spell.needs) return 'yellow'
  if ('Black magic' in spell.needs) return 'black'
  return 'blue'
}
