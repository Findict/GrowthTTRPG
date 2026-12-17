import type { DieSize, TraitRarity } from '../types'

// Numbers from the rules notes (Documentation/Rules).
// Placeholders for things that aren't decided yet are marked.

export const DIE_SIZES: DieSize[] = [4, 6, 8, 10, 12]

/** Levels a die costs: a d4 is 1, every step up is 1 more. */
export const DIE_COST: Record<DieSize, number> = { 4: 1, 6: 2, 8: 3, 10: 4, 12: 5 }

export const MAX_DICE = 6
export const MIN_LEVELS = 1
export const MAX_LEVELS = 30
/** A normal campaign starts at 2. */
export const DEFAULT_LEVELS = 2

export const MAX_PROFICIENCY = 20

/** Placeholder: experience a proficiency needs to go from `level` to the next. Not decided yet. */
export function experienceForNextLevel(level: number): number {
  return (level + 1) * 10
}

/** You can prepare half your levels in spells, rounded down. */
export function spellSlotsFor(levels: number): number {
  return Math.floor(levels / 2)
}

/**
 * Time units a spell takes to learn, when its entry doesn't say: about 1.75 × its charge cost, and at least 2. The
 * game's spells all say: these are a first draft.
 */
export function defaultLearnTime(cost: number): number {
  return Math.max(2, Math.round(cost * 1.75))
}

// Downtime (Rules/World Systems/Down Time)

/** One time unit per 15 minutes of downtime. */
export const MINUTES_PER_TIME_UNIT = 15

/** A tutor must be this many levels better than you in the proficiency. */
export const TUTOR_GAP = 3
/** Traits that make the gap smaller. */
export const TUTOR_GAP_TRAITS: Record<string, number> = { 'Good Student': 2, 'Gifted Talent': 1 }

/** Training or being tutored: your energy dice count this many times when you pass the check, and once if not. */
export const TRAINING_PASSED = 3
/** A tutor's energy dice always count this many times. */
export const TUTOR_COUNTS = 3

// Health and wounds (Rules/Combat/Health and Wounds)

/** At 0 health a wound starts at this, plus the overkill and their roll. */
export const WOUND_BASE = 3
/** With a wound over this, you're incapacitated: out for the rest of the combat. */
export const INCAPACITATED_OVER = 20
/** Incapacitated with a wound of this or more: an enemy can go for a killing blow. */
export const KILLING_BLOW_FROM = 20
/** A severe wound's severity: overkill + their roll, divided by this, rounded down. */
export const SEVERITY_DIVISOR = 4

/** Medical kits make Medicine checks easier by their number (Rules/Equipment/Medical Kits). */
export const MEDICAL_KITS: { name: string; easier: number }[] = [
  { name: 'No kit', easier: 0 },
  { name: 'Primitive kit', easier: 3 },
  { name: 'Advanced kit', easier: 6 },
  { name: 'Professional kit', easier: 10 },
]

/** Recommended: draw 10 random traits, pick 3. */
export const TRAIT_DRAW = 10
export const TRAIT_PICK = 3

/** How likely a trait is to be drawn. Rarer traits come up less often; curses never. */
export const RARITY_WEIGHT: Record<TraitRarity, number> = {
  common: 3,
  uncommon: 2,
  rare: 1,
  legendary: 0.5,
  curse: 0,
}

/** The order traits are listed in, with the name shown for each rarity. */
export const RARITIES: { rarity: TraitRarity; label: string }[] = [
  { rarity: 'common', label: 'Common' },
  { rarity: 'uncommon', label: 'Uncommon' },
  { rarity: 'rare', label: 'Rare' },
  { rarity: 'legendary', label: 'Legendary' },
  { rarity: 'curse', label: 'Curse' },
]

/** Extra points at character creation (Rules/Characters/Character Creation/_Character Creation#Extra points). */
export const EXTRA_STAT_POINTS = 3
export const EXTRA_PROFICIENCY_POINTS = 3
/** Taking no weapon, and fighting with your fists, starts you with this much more Unarmed. */
export const NO_WEAPON_UNARMED = 2
