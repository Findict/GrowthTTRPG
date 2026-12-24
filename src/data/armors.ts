import { shallowReactive } from 'vue'
import armorsFile from './json/armors.json'
import { readList, replaceAll, type Entry } from './load'
import type { Armor, ArmorType, EntryId } from '@/types'

// Armor: data/json/armors.json, from the rules note Rules/Equipment/Armor. "points" is what it takes off the damage of an
// attack that hits (logic/character/armor). Left out, as in files from before armor did anything, it's what the game's
// has that it takes the place of, or what's usual for its type. "weight": Rules/Equipment/Inventory#Weight.
//
// "start": false holds one back at character creation: it can only be had in play. Left out, it can be picked.

/** `points`: what's usual for it. */
export const ARMOR_TYPES: { type: ArmorType; label: string; points: number }[] = [
  { type: 'light', label: 'Light armor', points: 1 },
  { type: 'medium', label: 'Medium armor', points: 2 },
  { type: 'heavy', label: 'Heavy armor', points: 3 },
]

export const armorLabel = (type: ArmorType) => ARMOR_TYPES.find((t) => t.type === type)!.label

/** "Stops 2 damage", and for heavy armor "you can't dodge in it" */
export function describeArmor({ points, type }: Pick<Armor, 'points' | 'type'>): string {
  const stops = points ? `Stops ${points} damage` : 'Stops nothing'
  return type === 'heavy' ? `${stops}, but you can't dodge in it` : stops
}

/** The points of armor that doesn't say. */
export const usualPoints = (id: string, type: ArmorType) =>
  armorsFile.find((armor) => armor.id === id)?.points ?? ARMOR_TYPES.find((t) => t.type === type)!.points

export function readArmor(entry: Entry): Armor {
  const id = entry.id('armors')
  const type = entry.oneOf('type', ARMOR_TYPES.map((t) => t.type))
  return {
    id,
    name: entry.text('name'),
    type,
    points: entry.has('points') ? entry.number('points', { min: 0 }) : usualPoints(id, type),
    weight: entry.number('weight', { min: 0, whole: false }),
    description: entry.has('description') ? entry.text('description') : '',
    start: entry.has('start') ? entry.bool('start') : true,
  }
}

/** The game's own armor. */
export const GAME_ARMORS: Armor[] = readList('armors.json', armorsFile, readArmor)

/** The armor in use: the game's, with homebrew on top when a campaign has some (logic/homebrew/homebrew). */
export const ARMORS = shallowReactive<Armor[]>([])

export function setArmors(list: readonly Armor[]) {
  replaceAll(ARMORS, list)
}
setArmors(GAME_ARMORS)

export function findArmor(id: EntryId<'armors'> | null | undefined): Armor | undefined {
  return ARMORS.find((armor) => armor.id === id)
}
