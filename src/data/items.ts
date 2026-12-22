import { shallowReactive } from 'vue'
import itemsFile from './json/items.json'
import { DATA_PROBLEMS, MAGIC_VALUE_NAMES, PROFICIENCY_NAMES, readList, replaceAll, STAT_NAMES, type Entry } from './load'
import { idFromName, linkTo } from './ids'
import { GAME_SPELLS } from './spells'
import type { EntryId, Item, ItemCount, Study } from '@/types'

// Items: data/json/items.json, from Rules/Equipment/Items. Something to carry and find, with a weight: 0 for most.
// Some can be studied in downtime (Rules/World Systems/Down Time#Study): a check to pass, and what passing gives. Weapon
// cards can have a study too (data/weapons), which unlocks their hidden actions.
// "medicine" makes one a medical kit: it makes a Medicine check that much easier, and is used up by it.
//
// In the file, "study" is { "check": "History", "easier": 2, "reward": "…", "experience": { "History": 10 },
// "spells": ["…"], "secret": "…" }: only "check" is needed, but it has to give something. "spells" are the ids of spells.

/** What a study's check can be on. */
export const STUDY_CHECKS: readonly string[] = [...STAT_NAMES, ...MAGIC_VALUE_NAMES, ...PROFICIENCY_NAMES]

export function readStudy(study: Entry): Study {
  return {
    check: study.name('check', STUDY_CHECKS, 'stat, magic value or proficiency'),
    easier: study.has('easier') ? study.number('easier') : 0,
    reward: study.has('reward') ? study.text('reward') : '',
    experience: study.has('experience') ? study.amounts('experience', PROFICIENCY_NAMES, 'proficiency') : {},
    // In the game's own files, they can be written by name too.
    spells: study.has('spells') ? study.links('spells', 'spells').map((id) => linkTo(id, GAME_SPELLS)) : [],
    secret: study.has('secret') ? study.text('secret') : '',
  }
}

/** Whether passing gives anything: a reward, experience or spells. (A weapon's hidden actions count too.) */
export function givesSomething(study: Study): boolean {
  return study.reward !== '' || Object.keys(study.experience).length > 0 || study.spells.length > 0
}

/** A copy of one of the game's kits from before "medicine" was in the files is still a kit. */
export const gameMedicine = (id: string) => itemsFile.find((item) => item.id === id)?.medicine ?? 0

export function readItem(entry: Entry): Item {
  const id = entry.id('items')
  const item: Item = {
    id,
    name: entry.text('name'),
    weight: entry.number('weight', { min: 0, whole: false }),
    description: entry.has('description') ? entry.text('description') : '',
    medicine: entry.has('medicine') ? entry.number('medicine', { min: 0 }) : gameMedicine(id),
    study: entry.has('study') ? readStudy(entry.object('study')) : null,
  }
  if (item.study && !givesSomething(item.study))
    entry.fail('studying it gives nothing: give its "study" a "reward", "experience" or "spells"')
  return item
}

/** The game's own items. */
export const GAME_ITEMS: Item[] = readList('items.json', itemsFile, readItem)

/** The items in use: the game's, with homebrew on top when a campaign has some (logic/homebrew/homebrew). */
export const ITEMS = shallowReactive<Item[]>([])

export function setItems(list: readonly Item[]) {
  replaceAll(ITEMS, list)
}
setItems(GAME_ITEMS)

export function findItem(id: EntryId<'items'> | null | undefined): Item | undefined {
  return ITEMS.find((item) => item.id === id)
}

/** What every character starts with (Rules/Equipment/Inventory#What you start with), besides what comes with their weapon. */
export const STARTING_ITEMS: ItemCount[] = [
  { id: idFromName('items', 'Primitive medical kit'), count: 2 },
  { id: idFromName('items', 'Professional medical kit'), count: 1 },
]

for (const { id } of STARTING_ITEMS)
  if (!GAME_ITEMS.some((item) => item.id === id))
    DATA_PROBLEMS.push(`items.json: there's no item with the id ${id}. Every character starts with it.`)

/** "3", "0.5" */
export const showWeight = (weight: number) => String(Number(weight.toFixed(2)))

/** "Weight 3" */
export const describeWeight = (weight: number) => `Weight ${showWeight(weight)}`

/** "History check", "Perception check, 2 easier" */
export function describeStudyCheck(study: Pick<Study, 'check' | 'easier'>): string {
  if (study.easier > 0) return `${study.check} check, ${study.easier} easier`
  if (study.easier < 0) return `${study.check} check, ${-study.easier} harder`
  return `${study.check} check`
}
