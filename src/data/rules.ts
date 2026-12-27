import { idFromName } from './ids'
import type { DieSize, TraitRarity } from '@/types'

// Numbers from the rules notes (Documentation/Rules).
// Placeholders for things that aren't decided yet are marked.

export const DIE_SIZES: DieSize[] = [4, 6, 8, 10, 12]

/** Levels a die costs: a d4 is 1, every step up is 1 more. */
export const DIE_COST: Record<DieSize, number> = { 4: 1, 6: 2, 8: 3, 10: 4, 12: 5 }

/** The level each die can be had from: the first at 1, the second at 2, the third at 5 (Rules/Characters/Levels). */
export const DICE_FROM_LEVEL = [1, 2, 5, 9, 14, 20]
export const MAX_DICE = DICE_FROM_LEVEL.length

/** The most energy dice a character or creature of this level can have. Dice from traits come on top. */
export function maxDiceFor(levels: number): number {
  return DICE_FROM_LEVEL.filter((from) => levels >= from).length
}

/** What's wrong with having this many dice at this level: null when it's fine. */
export function tooManyDice(count: number, levels: number): string | null {
  const max = maxDiceFor(levels)
  if (count <= max) return null
  const from = count <= MAX_DICE ? `${count} dice need level ${DICE_FROM_LEVEL[count - 1]}` : `${MAX_DICE} dice is the most`
  return `Too many dice for level ${levels}: ${max} at most (${from})`
}

/** Levels the dice cost together. */
export function diceCost(dice: readonly DieSize[]): number {
  return dice.reduce((sum, die) => sum + (DIE_COST[die] ?? 0), 0)
}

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

/** Goes onto the d20 of a saving throw against a spell, next to the charge it uses: the more it costs, the harder to resist. */
export function saveDifficultyFor(cost: number): number {
  return cost >= 9 ? -6 : cost >= 5 ? -8 : -10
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
/** Traits that make the gap smaller, by their id: these had these names when they got them. */
export const TUTOR_GAP_TRAITS: Record<string, number> = {
  [idFromName('traits', 'Good Student')]: 2,
  [idFromName('traits', 'Gifted Talent')]: 1,
}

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

// Armor (Rules/Combat/Defending/Armor)

/** Each point of armor takes 1 off the damage of an attack that hits, but at least this much gets through. */
export const ARMOR_LEAVES = 1

// Traits in a fight (Rules/Characters/Character Creation/Traits)

/** Pyromaniac: how much more fire deals. */
export const PYROMANIAC_DAMAGE = 2

// The end of a day (Rules/World Systems/The End of a Day)

/** Resting, a die on your health gives this many times what it shows. On a wound, it's once. */
export const REST_HEALTH_TIMES = 2

// Experience (Rules/Characters/Proficiencies#Gaining experience)

/** What a fight gives each character, for every level of the enemies in it: a level 2 goblin gives 10. */
export const FIGHT_EXPERIENCE_PER_LEVEL = 5

// How players get their traits at character creation: the draft modes (logic/rulesets/traitRules), and their defaults.
// Each is a campaign setting (Rules/Characters/Character Creation/_Character Creation#Traits).

/** Random draft, the usual way: draw 10 random traits, pick 3. */
export const TRAIT_DRAW = 10
export const TRAIT_PICK = 3
/** Pick from all: pick 3 from every Draft trait. */
export const TRAIT_PICK_FROM_ALL = 3
/** Rarity separated draft: draw this many of each rarity, and pick 3 of them all. */
export const TRAIT_RARITY_DRAFT: Record<TraitRarity, number> = { common: 8, uncommon: 5, rare: 3, epic: 2, legendary: 1 }
export const TRAIT_RARITY_PICK = 3
/** Random draw: 3 random traits, no choice. */
export const TRAIT_RANDOM_COUNT = 3
/** Random rarity draw: this many random traits of each rarity, no choice. */
export const TRAIT_RARITY_DRAW: Record<TraitRarity, number> = { common: 4, uncommon: 2, rare: 1, epic: 0, legendary: 0 }
/**
 * The chance of each trait, by rarity, in percent. In Total random, each trait's own chance of being given; in the
 * random draft and draw, how likely each trait is to be drawn, compared to the others.
 */
export const TRAIT_CHANCES: Record<TraitRarity, number> = { common: 5, uncommon: 2, rare: 0.8, epic: 0.3, legendary: 0.1 }

/** The order traits are listed in, with the name shown for each rarity. */
export const RARITIES: { rarity: TraitRarity; label: string }[] = [
  { rarity: 'common', label: 'Common' },
  { rarity: 'uncommon', label: 'Uncommon' },
  { rarity: 'rare', label: 'Rare' },
  { rarity: 'epic', label: 'Epic' },
  { rarity: 'legendary', label: 'Legendary' },
]

/** Extra points at character creation (Rules/Characters/Character Creation/_Character Creation#Extra points). */
export const EXTRA_STAT_POINTS = 3
export const EXTRA_PROFICIENCY_POINTS = 3
/** Taking no weapon, and fighting with your fists, starts you with this much more Unarmed. */
export const NO_WEAPON_UNARMED = 2
