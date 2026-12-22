import { shallowReactive } from 'vue'
import personalitiesFile from './json/personalities.json'
import { readList, replaceAll, type Entry } from './load'
import type { EntryId, Personality } from '@/types'

// Enemy personalities: data/json/personalities.json, from Rules/World Systems/Encounters/Enemy Personalities.
// Each is a name and a description that guide the GM in playing one enemy. Creatures list the ones they can draw.

export function readPersonality(entry: Entry): Personality {
  return { id: entry.id('personalities'), name: entry.text('name'), description: entry.text('description') }
}

/** The game's own personalities. */
export const GAME_PERSONALITIES: Personality[] = readList('personalities.json', personalitiesFile, readPersonality)

/** The personalities in use: the game's, with homebrew on top when a campaign has some (logic/homebrew/homebrew). */
export const PERSONALITIES = shallowReactive<Personality[]>([])

export function setPersonalities(list: readonly Personality[]) {
  replaceAll(PERSONALITIES, list)
}
setPersonalities(GAME_PERSONALITIES)

export function findPersonality(id: EntryId<'personalities'> | null | undefined): Personality | undefined {
  return PERSONALITIES.find((personality) => personality.id === id)
}
