import type { Species, SpeciesStart } from '../types'

/**
 * From Rules/World Lore/Humanoid Species.
 * A species sets everything a character starts with: health, movement, stats, magic values and proficiencies.
 * Anything left out starts at 0, so a species can also be unable to do something at all. A subspecies starts from its
 * species and changes a few more.
 */

/**
 * For now every species has the same health, movement and stats: not decided yet.
 * Movement 4 is the standard, an Orian human's.
 */
const SAME_FOR_NOW: SpeciesStart = {
  Health: 12,
  Movement: 4,
  Strength: 3,
  Dexterity: 3,
  Intelligence: 3,
  Charisma: 3,
  Constitution: 3,
}

export const SPECIES: Species[] = [
  {
    name: 'Human',
    start: {
      ...SAME_FOR_NOW,
      Unarmed: 1, Sprinting: 2, Jumping: 2, Climbing: 2, Swimming: 1, Riding: 2, Sneaking: 1, Pickpocketing: 1,
      Disguise: 1, Traps: 1, Persuasion: 3, Deception: 1, Intimidation: 1, Performance: 1, Perception: 2,
      Medicine: 1, Survival: 1, 'Animal handling': 1, Crafting: 2, Cooking: 2, History: 3,
    },
    subspecies: [
      { name: 'Orian' },
      { name: 'Neaman' },
    ],
  },
  {
    name: 'Elves',
    start: {
      ...SAME_FOR_NOW,
      Unarmed: 1, Sprinting: 2, Jumping: 2, Climbing: 2, Swimming: 1, Riding: 1, Sneaking: 2, Pickpocketing: 1,
      Disguise: 1, Traps: 1, Persuasion: 2, Deception: 1, Intimidation: 1, Performance: 2, Perception: 3,
      Medicine: 1, Survival: 1, 'Animal handling': 1, Crafting: 1, Cooking: 2, History: 5,
    },
    subspecies: [
      { name: 'High elves', start: { History: 7, 'Wind magic': 2, 'Blue magic': 2 } },
      { name: 'Wood elves', start: { 'Green magic': 3, Survival: 3, 'Animal handling': 3, Climbing: 3, Sneaking: 3 } },
      { name: 'Blue elves', start: { 'Water magic': 2, 'Ice magic': 1, 'Blue magic': 3, Swimming: 3 } },
      { name: 'Dark elves', start: { 'Illusion magic': 2, 'Blue magic': 2, Sneaking: 4, Perception: 4 } },
    ],
  },
  {
    name: 'Dwarves',
    start: {
      ...SAME_FOR_NOW,
      Unarmed: 2, Sprinting: 2, Jumping: 1, Climbing: 4, Swimming: 1, Riding: 1, Sneaking: 1, Pickpocketing: 1,
      Disguise: 1, Traps: 1, Persuasion: 2, Deception: 1, Intimidation: 2, Performance: 1, Perception: 2,
      Medicine: 1, Survival: 1, 'Animal handling': 1, Crafting: 3, Cooking: 2, History: 1,
    },
  },
  {
    name: 'Gnomes',
    start: {
      ...SAME_FOR_NOW,
      Unarmed: 1, 'Yellow magic': 1, Sprinting: 1, Jumping: 2, Climbing: 2, Swimming: 1, Riding: 1,
      Sneaking: 3, Lockpicking: 2, Pickpocketing: 1, Disguise: 1, Traps: 2, Persuasion: 2, Deception: 1,
      Intimidation: 1, Performance: 1, Perception: 2, Medicine: 1, Survival: 1, 'Animal handling': 1,
      Crafting: 3, Engineering: 5, Cooking: 2, History: 1,
    },
  },
  {
    name: 'Werekoy',
    start: {
      ...SAME_FOR_NOW,
      Unarmed: 1, Sprinting: 2, Jumping: 1, Climbing: 2, Swimming: 5, Riding: 1, Sneaking: 1, Pickpocketing: 1,
      Disguise: 1, Traps: 1, Persuasion: 2, Deception: 1, Intimidation: 1, Performance: 1, Perception: 2,
      Medicine: 1, Survival: 1, 'Animal handling': 1, Crafting: 1, Cooking: 2, History: 1,
    },
    subspecies: [
      { name: 'Siyokoy' },
      { name: 'Jungkoy' },
    ],
  },
  {
    name: "Na'gy",
    start: {
      ...SAME_FOR_NOW,
      Unarmed: 2, Sprinting: 2, Jumping: 2, Climbing: 3, Swimming: 3, Riding: 1, Sneaking: 4, Pickpocketing: 1,
      Disguise: 1, Traps: 1, Persuasion: 2, Deception: 1, Intimidation: 3, Performance: 1, Perception: 2,
      Medicine: 1, Survival: 1, 'Animal handling': 1, Crafting: 1, Cooking: 2, History: 1,
    },
  },
  {
    name: 'Torri',
    start: {
      ...SAME_FOR_NOW,
      Unarmed: 1, Sprinting: 2, Jumping: 10, Climbing: 3, Swimming: 1, Riding: 1, Sneaking: 1,
      Pickpocketing: 1, Disguise: 1, Traps: 1, Persuasion: 2, Deception: 1, Intimidation: 1, Performance: 1,
      Perception: 4, Medicine: 1, Survival: 1, 'Animal handling': 1, Crafting: 1, Cooking: 2, History: 1,
    },
  },
  {
    name: 'Cyrric',
    start: {
      ...SAME_FOR_NOW,
      Unarmed: 1, 'Ice magic': 1, 'Blue magic': 1, Sprinting: 2, Jumping: 2, Climbing: 3, Swimming: 2, Riding: 1,
      Sneaking: 1, Pickpocketing: 1, Disguise: 1, Traps: 1, Persuasion: 2, Deception: 1, Intimidation: 1,
      Performance: 1, Perception: 2, Medicine: 1, Survival: 4, 'Animal handling': 1, Crafting: 1, Cooking: 2, History: 1,
    },
  },
]

/** Old names that saved characters may still have. */
export const RENAMED_SPECIES: Record<string, string> = { 'Red elves': 'Wood elves' }

/**
 * The starting values for a species or subspecies name, in order: the species, then the subspecies.
 * Each layer is labelled, so the sheet can show where a starting value comes from.
 */
export function speciesStart(name: string): { label: string; start: SpeciesStart }[] {
  for (const species of SPECIES) {
    if (species.name === name) return [{ label: species.name, start: species.start }]
    const sub = species.subspecies?.find((s) => s.name === name)
    if (sub) {
      return [
        { label: species.name, start: species.start },
        { label: sub.name, start: sub.start ?? {} },
      ]
    }
  }
  return []
}
