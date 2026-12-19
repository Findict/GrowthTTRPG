import { shallowReactive } from 'vue'
import backgroundsFile from './json/backgrounds.json'
import { describeAmounts, MAGIC_VALUE_NAMES, PROFICIENCY_NAMES, readList, replaceAll, type Entry } from './load'
import type { Background, BackgroundKind } from '@/types'

// Backgrounds: data/json/backgrounds.json, from Rules/Characters/Character Creation/Backgrounds.
// Every character has two: a childhood (8 points, +1 or +2 at a time) and a young adult background (10 points, one
// proficiency at +4 or +5). "mods" adds to proficiencies, and a few to magic values, e.g. { "Smithing": 5 }.

export const BACKGROUND_KINDS: { kind: BackgroundKind; label: string; points: number }[] = [
  { kind: 'childhood', label: 'Childhood', points: 8 },
  { kind: 'young adult', label: 'Young adult', points: 10 },
]

export function readBackground(entry: Entry): Background {
  const mods = entry.amounts('mods', [...PROFICIENCY_NAMES, ...MAGIC_VALUE_NAMES], 'proficiency or magic value')
  return {
    name: entry.text('name'),
    kind: entry.oneOf(
      'kind',
      BACKGROUND_KINDS.map((k) => k.kind),
    ),
    description: entry.text('description'),
    effects: describeAmounts(mods),
    mods,
  }
}

/** Two backgrounds are the same when they have the same name and kind: a childhood and a young adult one can share it. */
export const sameBackground = (a: Background, b: Background) => a.name === b.name && a.kind === b.kind

/** The game's own backgrounds. */
export const GAME_BACKGROUNDS: Background[] = readList('backgrounds.json', backgroundsFile, readBackground, sameBackground)

/** The backgrounds in use: the game's, with homebrew on top when a campaign has some (logic/homebrew/homebrew). */
export const BACKGROUNDS = shallowReactive<Background[]>([...GAME_BACKGROUNDS])

export function setBackgrounds(list: readonly Background[]) {
  replaceAll(BACKGROUNDS, list)
}

export function findBackground(name: string | undefined, kind?: BackgroundKind): Background | undefined {
  return BACKGROUNDS.find((background) => background.name === name && (kind === undefined || background.kind === kind))
}

/** Older saves had one background: these were childhoods, and are now called this. */
export const RENAMED_CHILDHOODS: Record<string, string> = {
  'Street urchin': 'City streets',
  'Noble-born': 'Noble house',
  'Raised in the wild': 'The wilds',
  'Caravan child': 'Caravan',
}
