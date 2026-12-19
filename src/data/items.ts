import { shallowReactive } from 'vue'
import itemsFile from './json/items.json'
import { MAGIC_VALUE_NAMES, PROFICIENCY_NAMES, readList, replaceAll, STAT_NAMES, type Entry } from './load'
import type { Item, Study } from '@/types'

// Items: data/json/items.json, from Rules/Equipment/Items. Something to carry and find, with a weight in kilograms.
// Some can be studied in downtime (Rules/World Systems/Down Time#Study): a check to pass, and what passing gives. Weapon
// cards can have a study too (data/weapons), which unlocks their hidden actions.
//
// In the file, "study" is { "check": "History", "easier": 2, "reward": "…", "experience": { "History": 10 },
// "spells": ["Light"], "secret": "…" }: only "check" is needed, but it has to give something.

/** What a study's check can be on. */
export const STUDY_CHECKS: readonly string[] = [...STAT_NAMES, ...MAGIC_VALUE_NAMES, ...PROFICIENCY_NAMES]

export function readStudy(study: Entry): Study {
  return {
    check: study.name('check', STUDY_CHECKS, 'stat, magic value or proficiency'),
    easier: study.has('easier') ? study.number('easier') : 0,
    reward: study.has('reward') ? study.text('reward') : '',
    experience: study.has('experience') ? study.amounts('experience', PROFICIENCY_NAMES, 'proficiency') : {},
    spells: study.has('spells') ? study.texts('spells') : [],
    secret: study.has('secret') ? study.text('secret') : '',
  }
}

/** Whether passing gives anything: a reward, experience or spells. (A weapon's hidden actions count too.) */
export function givesSomething(study: Study): boolean {
  return study.reward !== '' || Object.keys(study.experience).length > 0 || study.spells.length > 0
}

export function readItem(entry: Entry): Item {
  const item: Item = {
    name: entry.text('name'),
    weight: entry.number('weight', { min: 0, whole: false }),
    description: entry.has('description') ? entry.text('description') : '',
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

export function findItem(name: string | null | undefined): Item | undefined {
  return ITEMS.find((item) => item.name === name)
}

/** "1.5 kg", "200 g" */
export function describeWeight(kilograms: number): string {
  if (kilograms > 0 && kilograms < 1) return `${Math.round(kilograms * 1000)} g`
  return `${Number(kilograms.toFixed(2))} kg`
}

/** "History check", "Perception check, 2 easier" */
export function describeStudyCheck(study: Pick<Study, 'check' | 'easier'>): string {
  if (study.easier > 0) return `${study.check} check, ${study.easier} easier`
  if (study.easier < 0) return `${study.check} check, ${-study.easier} harder`
  return `${study.check} check`
}
