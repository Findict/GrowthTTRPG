import { shallowReactive } from 'vue'
import armorsFile from './json/armors.json'
import { readList, replaceAll, type Entry } from './load'
import type { Armor, ArmorType, EntryId } from '@/types'

// Armor: data/json/armors.json, from the rules note Rules/Equipment/Armor. What it does isn't decided yet, so for now
// each one only has what it's made of and a weight (Rules/Equipment/Inventory#Weight).
//
// "start": false holds one back at character creation: it can only be had in play. Left out, it can be picked.

export const ARMOR_TYPES: { type: ArmorType; label: string }[] = [
  { type: 'light', label: 'Light armor' },
  { type: 'medium', label: 'Medium armor' },
  { type: 'heavy', label: 'Heavy armor' },
]

export const armorLabel = (type: ArmorType) => ARMOR_TYPES.find((t) => t.type === type)!.label

export function readArmor(entry: Entry): Armor {
  return {
    id: entry.id('armors'),
    name: entry.text('name'),
    type: entry.oneOf('type', ARMOR_TYPES.map((t) => t.type)),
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
