import { shallowReactive } from 'vue'
import traitsFile from './json/traits.json'
import { MAGIC_VALUE_NAMES, PROFICIENCY_NAMES, readList, replaceAll, STAT_NAMES, type Entry } from './load'
import { DIE_SIZES, RARITIES } from './rules'
import type { Trait } from '../types'

// Traits: data/json/traits.json, from Rules/Characters/Character Creation/Traits.
// "effects" is the text shown to players. "mods" changes numbers by name, e.g. { "Strength": 2 }; "fixed" holds one
// at a value, e.g. { "Deception": 0 }; "bonusDice" adds energy dice, e.g. [4]. "gained": leave out for traits you pick,
// or "earned" or "given".

const CHANGEABLE = ['Health', 'Movement', ...STAT_NAMES, ...MAGIC_VALUE_NAMES, ...PROFICIENCY_NAMES]
const WHAT = 'stat, magic value or proficiency'

export function readTrait(entry: Entry): Trait {
  const trait: Trait = {
    name: entry.text('name'),
    rarity: entry.oneOf('rarity', RARITIES.map((r) => r.rarity)),
    description: entry.text('description'),
    effects: entry.text('effects'),
  }
  if (entry.has('gained')) trait.gained = entry.oneOf('gained', ['picked', 'earned', 'given'] as const)
  if (entry.has('mods')) trait.mods = entry.amounts('mods', CHANGEABLE, WHAT)
  if (entry.has('fixed')) trait.fixed = entry.amounts('fixed', CHANGEABLE, WHAT)
  if (entry.has('bonusDice')) trait.bonusDice = entry.numbersFrom('bonusDice', DIE_SIZES)
  return trait
}

/** The game's own traits. */
export const GAME_TRAITS: Trait[] = readList('traits.json', traitsFile, readTrait)

/** The traits in use: the game's, with homebrew on top when a campaign has some (logic/homebrew). */
export const TRAITS = shallowReactive<Trait[]>([])

/** Whether a trait can be drawn or picked at character creation. Earned and given traits can't. */
export function isPickable(trait: Trait): boolean {
  return (trait.gained ?? 'picked') === 'picked'
}

export const PICKABLE_TRAITS = shallowReactive<Trait[]>([])

/** Traits you only get in play: earned, or given (curses). */
export const OTHER_TRAITS = shallowReactive<Trait[]>([])

export function setTraits(list: readonly Trait[]) {
  replaceAll(TRAITS, list)
  replaceAll(PICKABLE_TRAITS, list.filter(isPickable))
  replaceAll(OTHER_TRAITS, list.filter((trait) => !isPickable(trait)))
}
setTraits(GAME_TRAITS)

/** How many of these traits count towards the traits picked at character creation. */
export function countPicked(names: string[]): number {
  return PICKABLE_TRAITS.filter((trait) => names.includes(trait.name)).length
}
