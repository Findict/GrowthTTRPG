import { shallowReactive } from 'vue'
import traitsFile from './json/traits.json'
import { MAGIC_VALUE_NAMES, PROFICIENCY_NAMES, readList, replaceAll, STAT_NAMES, type Entry } from './load'
import { DIE_SIZES, RARITIES } from './rules'
import type { Character, EntryId, Trait, TraitFlag, TraitRarity } from '@/types'

// Traits: data/json/traits.json, from Rules/Characters/Character Creation/Traits.
// "effects" is the text shown to players. "mods" changes numbers by name, e.g. { "Strength": 2 }; "fixed" holds one
// at a value, e.g. { "Deception": 0 }; "bonusDice" adds energy dice, e.g. [4]. "flags": leave out for a trait that
// can only come up at character creation (["draft"]); otherwise any of "draft", "obtainable" and "curse".

const CHANGEABLE = ['Health', 'Movement', ...STAT_NAMES, ...MAGIC_VALUE_NAMES, ...PROFICIENCY_NAMES]
const WHAT = 'stat, magic value or proficiency'

/** The flags, with what each means. */
export const TRAIT_FLAGS: { flag: TraitFlag; label: string; help: string }[] = [
  { flag: 'draft', label: 'Draft', help: 'Can come up at character creation: drawn or picked' },
  { flag: 'obtainable', label: 'Obtainable', help: 'Can be had in play: the GM gives it' },
  { flag: 'curse', label: 'Curse', help: 'Wholly negative, and can be lifted: the GM decides when' },
]

const RARITY_NAMES = RARITIES.map((r) => r.rarity as string)
const FLAG_NAMES = TRAIT_FLAGS.map((f) => f.flag as string)

/**
 * An older file's flags. It had none: "gained" said how you got a trait (picked, earned or given, left out for
 * picked), and a curse was a rarity of its own.
 */
export function oldFlags(gained: string | null, oldCurse: boolean): TraitFlag[] {
  const flags: TraitFlag[] = gained === 'earned' || gained === 'given' || (oldCurse && !gained) ? ['obtainable'] : ['draft']
  return oldCurse ? [...flags, 'curse'] : flags
}

/** Flags in the order they're listed, without repeats. */
export const sortedFlags = (flags: readonly string[]): TraitFlag[] =>
  TRAIT_FLAGS.map((f) => f.flag).filter((flag) => flags.includes(flag))

function readFlags(entry: Entry, oldCurse: boolean): TraitFlag[] {
  if (entry.has('flags')) {
    const flags = entry.texts('flags')
    const unknown = flags.filter((flag) => !FLAG_NAMES.includes(flag))
    if (unknown.length) entry.fail(`"flags" can hold "draft", "obtainable" and "curse", not "${unknown.join('", "')}"`)
    return sortedFlags(flags)
  }
  return oldFlags(entry.has('gained') ? entry.oneOf('gained', ['picked', 'earned', 'given'] as const) : null, oldCurse)
}

export function readTrait(entry: Entry): Trait {
  const name = entry.text('name')
  const rawRarity = entry.raw('rarity')
  // An older file's curse: a Common one, now that curses have rarities too.
  const oldCurse = rawRarity === 'curse'
  if (!oldCurse && !RARITY_NAMES.includes(rawRarity as string))
    entry.fail(`"rarity" should be "${RARITY_NAMES.join('", "')}", not ${JSON.stringify(rawRarity)}`)
  const trait: Trait = {
    id: entry.id('traits'),
    name,
    rarity: oldCurse ? 'common' : (rawRarity as TraitRarity),
    description: entry.text('description'),
    effects: entry.text('effects'),
    flags: readFlags(entry, oldCurse),
  }
  if (entry.has('mods')) trait.mods = entry.amounts('mods', CHANGEABLE, WHAT)
  if (entry.has('fixed')) trait.fixed = entry.amounts('fixed', CHANGEABLE, WHAT)
  if (entry.has('bonusDice')) trait.bonusDice = entry.numbersFrom('bonusDice', DIE_SIZES)
  return trait
}

/** The game's own traits. */
export const GAME_TRAITS: Trait[] = readList('traits.json', traitsFile, readTrait)

/** The traits in use: the game's, with homebrew on top when a campaign has some (logic/homebrew/homebrew). */
export const TRAITS = shallowReactive<Trait[]>([])

export const isDraft = (trait: Trait) => trait.flags.includes('draft')
export const isObtainable = (trait: Trait) => trait.flags.includes('obtainable')
export const isCurse = (trait: Trait) => trait.flags.includes('curse')

/** Traits that can come up at character creation: drawn or picked. */
export const DRAFT_TRAITS = shallowReactive<Trait[]>([])

/** Traits the GM can give in play. */
export const OBTAINABLE_TRAITS = shallowReactive<Trait[]>([])

export function setTraits(list: readonly Trait[]) {
  replaceAll(TRAITS, list)
  replaceAll(DRAFT_TRAITS, list.filter(isDraft))
  replaceAll(OBTAINABLE_TRAITS, list.filter(isObtainable))
}
setTraits(GAME_TRAITS)

export function findTrait(id: EntryId<'traits'>): Trait | undefined {
  return TRAITS.find((trait) => trait.id === id)
}

/**
 * The traits a character got at character creation: their Draft traits, but not one the GM gave in play. These count
 * towards the traits picked.
 */
export function creationTraits(character: Pick<Character, 'traits' | 'givenTraits'>): EntryId<'traits'>[] {
  const given = character.givenTraits ?? []
  return character.traits.filter((id) => !given.includes(id) && DRAFT_TRAITS.some((trait) => trait.id === id))
}

/** "Rare curse", "Common". */
export function describeRarity(trait: Trait): string {
  const label = RARITIES.find((r) => r.rarity === trait.rarity)?.label ?? trait.rarity
  return isCurse(trait) ? `${label} curse` : label
}
