import { ref, watch } from 'vue'
import backgroundsFile from '@/data/json/backgrounds.json'
import creaturesFile from '@/data/json/creatures.json'
import itemsFile from '@/data/json/items.json'
import personalitiesFile from '@/data/json/personalities.json'
import spellsFile from '@/data/json/spells.json'
import traitsFile from '@/data/json/traits.json'
import weaponsFile from '@/data/json/weapons.json'
import { GAME_BACKGROUNDS, readBackground, sameBackground, setBackgrounds } from '@/data/backgrounds'
import { creatureProblems, GAME_CREATURES, readCreature, setCreatures } from '@/data/creatures'
import { GAME_ITEMS, readItem, setItems } from '@/data/items'
import { readEntries, type Entry } from '@/data/load'
import { GAME_PERSONALITIES, readPersonality, setPersonalities } from '@/data/personalities'
import { GAME_SPELLS, readSpell, setSpells } from '@/data/spells'
import { GAME_TRAITS, readTrait, setTraits } from '@/data/traits'
import { FISTS, GAME_WEAPONS, readCard, setWeapons } from '@/data/weapons'
import { newId } from '@/logic/character/character'
import { formatJson } from '@/logic/shared/files'
import type { Background, Creature, Item, Personality, Spell, Trait, Weapon } from '@/types'

// Homebrew: a GM's own weapons and shields, spells, traits, backgrounds, items, creatures and enemy personalities,
// together in one dataset (one JSON file). A campaign can use one: the characters made for it use it, and so do its
// encounters and downtime. Players get it with the campaign, all but the creatures and personalities (those are the
// GM's) and what studying something gives that's only for the GM.
// For each kind, the dataset's entries go on top of the game's, or are used instead of them: the GM picks.
// Entries are kept just as they're written in the game's files (data/json), so a dataset exports and imports without
// losing anything, and each entry is checked the same way the game's own are.

export type HomebrewKind = 'weapons' | 'spells' | 'traits' | 'backgrounds' | 'items' | 'creatures' | 'personalities'

export const HOMEBREW_KINDS: { kind: HomebrewKind; label: string; one: string; file: string }[] = [
  { kind: 'weapons', label: 'Weapons and shields', one: 'card', file: 'weapons.json' },
  { kind: 'spells', label: 'Spells', one: 'spell', file: 'spells.json' },
  { kind: 'traits', label: 'Traits', one: 'trait', file: 'traits.json' },
  { kind: 'backgrounds', label: 'Backgrounds', one: 'background', file: 'backgrounds.json' },
  { kind: 'items', label: 'Items', one: 'item', file: 'items.json' },
  { kind: 'creatures', label: 'Creatures', one: 'creature', file: 'creatures.json' },
  { kind: 'personalities', label: 'Enemy personalities', one: 'personality', file: 'personalities.json' },
]

/** Only for the GM: players in a lobby don't get these. */
const GM_ONLY: HomebrewKind[] = ['creatures', 'personalities']

/** An entry as it's written in a data file: { "name": "…", … }. */
export type RawEntry = Record<string, unknown>

export interface Homebrew {
  id: string
  name: string
  description: string
  /**
   * The kinds whose entries are used instead of the game's: the game's are left out (while the dataset has any of
   * that kind). The others go on top of the game's: an entry with the same name as one of the game's takes its place.
   */
  replaces: HomebrewKind[]
  weapons: RawEntry[]
  spells: RawEntry[]
  traits: RawEntry[]
  backgrounds: RawEntry[]
  items: RawEntry[]
  creatures: RawEntry[]
  personalities: RawEntry[]
  updatedAt: string
}

/** The game's own entries, as written in its files. */
export const GAME_FILES: Record<HomebrewKind, RawEntry[]> = {
  weapons: weaponsFile as RawEntry[],
  spells: spellsFile as RawEntry[],
  traits: traitsFile as RawEntry[],
  backgrounds: backgroundsFile as RawEntry[],
  items: itemsFile as RawEntry[],
  creatures: creaturesFile as RawEntry[],
  personalities: personalitiesFile as RawEntry[],
}

const isFields = (value: unknown): value is RawEntry => typeof value === 'object' && value !== null && !Array.isArray(value)
const entriesIn = (value: unknown): RawEntry[] => (Array.isArray(value) ? value.filter(isFields) : [])

/** Two entries are the same one: the same name, and for backgrounds the same kind too. */
export function sameEntry(kind: HomebrewKind, a: RawEntry, b: RawEntry): boolean {
  return a.name === b.name && (kind !== 'backgrounds' || a.kind === b.kind)
}

/** A dataset from a file, another browser or an older save, with whatever's missing filled in. Null if it isn't one. */
export function toHomebrew(value: unknown): Homebrew | null {
  if (!isFields(value) || !HOMEBREW_KINDS.some(({ kind }) => Array.isArray(value[kind]))) return null
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  const kinds = HOMEBREW_KINDS.map(({ kind }) => kind)
  // Older files: one "replacesGame" for every kind.
  const replaces = Array.isArray(value.replaces)
    ? kinds.filter((kind) => (value.replaces as unknown[]).includes(kind))
    : value.replacesGame === true
      ? kinds
      : []
  return {
    id: typeof value.id === 'string' && value.id ? value.id : newId(),
    name: name || 'Homebrew',
    description: typeof value.description === 'string' ? value.description : '',
    replaces,
    weapons: entriesIn(value.weapons),
    spells: entriesIn(value.spells),
    traits: entriesIn(value.traits),
    backgrounds: entriesIn(value.backgrounds),
    items: entriesIn(value.items),
    creatures: entriesIn(value.creatures),
    personalities: entriesIn(value.personalities),
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
  }
}

/** An entry without its study's GM-only part. */
export function withoutSecret(entry: RawEntry): RawEntry {
  if (!isFields(entry.study) || !('secret' in entry.study)) return entry
  const { secret: _secret, ...study } = entry.study
  return { ...entry, study }
}

/**
 * What players in a lobby get of a dataset: all but the GM's creatures and personalities, and the GM's own notes on
 * studying items and weapons. (What studying gives, and a weapon's hidden actions, they do get: the app only shows
 * them once studied.)
 */
export function forPlayers(dataset: Homebrew | null | undefined): Homebrew | null {
  if (!dataset) return null
  return {
    ...dataset,
    weapons: dataset.weapons.map(withoutSecret),
    items: dataset.items.map(withoutSecret),
    ...Object.fromEntries(GM_ONLY.map((kind) => [kind, []])),
  }
}

// ---------- Saved in the browser ----------

/** The GM's own datasets. */
const OWN_KEY = 'growth.homebrew'
/** Datasets that came with a campaign joined as a player, by id: characters made for it need them later too. */
const RECEIVED_KEY = 'growth.homebrew.received'

function loadOwn(): Homebrew[] {
  try {
    const raw = localStorage.getItem(OWN_KEY)
    return raw ? (JSON.parse(raw) as unknown[]).map(toHomebrew).filter((d): d is Homebrew => d !== null) : []
  } catch {
    return []
  }
}

function loadReceived(): Record<string, Homebrew> {
  try {
    const raw = localStorage.getItem(RECEIVED_KEY)
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
    const kept: Record<string, Homebrew> = {}
    for (const value of Object.values(all)) {
      const dataset = toHomebrew(value)
      if (dataset) kept[dataset.id] = dataset
    }
    return kept
  } catch {
    return {}
  }
}

const own = ref<Homebrew[]>(loadOwn())
const received = ref<Record<string, Homebrew>>(loadReceived())

watch(own, (list) => localStorage.setItem(OWN_KEY, JSON.stringify(list)), { deep: true })
watch(received, (all) => localStorage.setItem(RECEIVED_KEY, JSON.stringify(all)), { deep: true })

// The app open in another tab: keep up with its changes, so neither overwrites the other.
window.addEventListener('storage', (event) => {
  if (event.key === OWN_KEY) own.value = loadOwn()
  if (event.key === RECEIVED_KEY) received.value = loadReceived()
})

/** A dataset by id: one of the GM's own, or one that came with a campaign. */
export function findHomebrew(id: string | null | undefined): Homebrew | undefined {
  if (!id) return undefined
  return own.value.find((dataset) => dataset.id === id) ?? received.value[id]
}

/** Keeps a dataset that came with a campaign, so characters made for that campaign still show right later. */
export function keepReceived(dataset: Homebrew) {
  const kept = received.value[dataset.id]
  if (kept && JSON.stringify(kept) === JSON.stringify(dataset)) return
  received.value = { ...received.value, [dataset.id]: dataset }
}

/** What a file held: a whole dataset, or one of the game's data files (a list of one kind). */
export type ImportedData = { dataset: Homebrew } | { kind: HomebrewKind; entries: RawEntry[] }
export type Imported = ImportedData | { error: string }

/** The kinds a file has entries of. */
export function kindsIn(imported: ImportedData): HomebrewKind[] {
  if ('kind' in imported) return imported.entries.length ? [imported.kind] : []
  return HOMEBREW_KINDS.map(({ kind }) => kind).filter((kind) => imported.dataset[kind].length > 0)
}

function entriesOf(imported: ImportedData, kind: HomebrewKind): RawEntry[] {
  if ('kind' in imported) return imported.kind === kind ? imported.entries : []
  return imported.dataset[kind]
}

/** "7 items, 2 spells" */
export function describeImported(imported: ImportedData): string {
  const parts = kindsIn(imported).map((kind) => {
    const label = HOMEBREW_KINDS.find((k) => k.kind === kind)!.label.toLowerCase()
    return `${entriesOf(imported, kind).length} ${label}`
  })
  return parts.join(', ') || 'nothing'
}

/** Which kind of entries a list holds, by the fields only that kind has. */
function kindOfList(list: RawEntry[]): HomebrewKind | null {
  const first = list[0]
  if (!first) return null
  if ('actions' in first) return 'weapons'
  if ('group' in first || 'needs' in first) return 'spells'
  if ('rarity' in first || 'effects' in first) return 'traits'
  if ('health' in first || 'stats' in first) return 'creatures'
  if ('weight' in first) return 'items'
  if ('kind' in first) return 'backgrounds'
  if ('description' in first) return 'personalities'
  return null
}

/** "weapons and shields, spells, … or enemy personalities" */
const KIND_NAMES = HOMEBREW_KINDS.map(({ label }) => label.toLowerCase())
const ANY_KIND = `${KIND_NAMES.slice(0, -1).join(', ')} or ${KIND_NAMES[KIND_NAMES.length - 1]}`

/** Reads a file's text. */
export function readImport(text: string): Imported {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    return { error: `That isn't a JSON file: ${(error as Error).message}` }
  }
  if (Array.isArray(value)) {
    const entries = entriesIn(value)
    const kind = kindOfList(entries)
    return kind
      ? { kind, entries }
      : { error: `That's a list, but not of ${ANY_KIND}.` }
  }
  // A ruleset, homebrew or campaign file (logic/campaign/exports): its homebrew.
  if (isFields(value) && typeof value.growth === 'string') {
    const dataset = isFields(value.homebrew) ? toHomebrew({ name: value.name, ...value.homebrew }) : null
    return dataset ? { dataset } : { error: `That ${value.growth} file has no homebrew in it.` }
  }
  const dataset = toHomebrew(value)
  return dataset
    ? { dataset }
    : { error: `That file has none of the game's data in it: ${ANY_KIND}.` }
}

/** The same dataset: everything in its file is the same. */
export function sameHomebrew(a: Homebrew, b: Homebrew): boolean {
  return homebrewFile(a) === homebrewFile(b)
}

export function useHomebrew() {
  function find(id: string): Homebrew | undefined {
    return own.value.find((dataset) => dataset.id === id)
  }

  /** Changes a dataset, if it still exists, and marks it changed. */
  function change(id: string, apply: (dataset: Homebrew) => void) {
    const dataset = find(id)
    if (!dataset) return
    apply(dataset)
    dataset.updatedAt = new Date().toISOString()
  }

  /** A new dataset: empty, or a copy of all the game's data to change. */
  function create(name: string, copyGame = false): Homebrew {
    const copy = (kind: HomebrewKind) => (copyGame ? (JSON.parse(JSON.stringify(GAME_FILES[kind])) as RawEntry[]) : [])
    own.value.push({
      id: newId(),
      name,
      description: '',
      replaces: copyGame ? HOMEBREW_KINDS.map(({ kind }) => kind) : [],
      weapons: copy('weapons'),
      spells: copy('spells'),
      traits: copy('traits'),
      backgrounds: copy('backgrounds'),
      items: copy('items'),
      creatures: copy('creatures'),
      personalities: copy('personalities'),
      updatedAt: new Date().toISOString(),
    })
    return own.value[own.value.length - 1]
  }

  /** Adds an imported dataset as a new one of the GM's own, even if they already have it: a copy, with its own id. */
  function add(dataset: Homebrew): Homebrew {
    own.value.push({ ...dataset, id: newId(), updatedAt: new Date().toISOString() })
    return own.value[own.value.length - 1]
  }

  /**
   * A dataset from a ruleset, homebrew or campaign file, as one of the GM's own: the one they have if it's just the
   * same, or else added, keeping its id when that's free (characters and campaigns name their dataset by id). But a
   * ruleset's dataset, named after the ruleset's hash (logic/rulesets/rulesets), gets an id of its own: the GM can change it.
   */
  function adopt(dataset: Homebrew): Homebrew {
    const existing = find(dataset.id)
    if (existing && sameHomebrew(existing, dataset)) return existing
    const keepId = !existing && !dataset.id.startsWith('ruleset-')
    own.value.push({ ...dataset, id: keepId ? dataset.id : newId(), updatedAt: new Date().toISOString() })
    return own.value[own.value.length - 1]
  }

  /** Puts an entry in: in place of the one with the same name (and kind), or `replacing` the one being edited. */
  function saveEntry(id: string, kind: HomebrewKind, entry: RawEntry, replacing?: RawEntry) {
    change(id, (dataset) => {
      const list = dataset[kind]
      const at = list.findIndex((existing) => (replacing ? sameEntry(kind, existing, replacing) : false))
      const same = list.findIndex((existing) => sameEntry(kind, existing, entry))
      if (at !== -1) {
        list[at] = entry
        // Renamed to the name of another one: that one makes way.
        if (same !== -1 && same !== at) list.splice(same, 1)
      } else if (same !== -1) list[same] = entry
      else list.push(entry)
    })
  }

  function removeEntry(id: string, kind: HomebrewKind, entry: RawEntry) {
    change(id, (dataset) => {
      dataset[kind] = dataset[kind].filter((existing) => !sameEntry(kind, existing, entry))
    })
  }

  /** Imported entries of one kind: each in place of one with the same name, or added. */
  function addEntries(id: string, kind: HomebrewKind, entries: RawEntry[]) {
    for (const entry of entries) saveEntry(id, kind, entry)
  }

  function remove(id: string) {
    own.value = own.value.filter((dataset) => dataset.id !== id)
  }

  /** Whether a kind's entries are used instead of the game's (true) or on top of them. */
  function setReplaces(id: string, kind: HomebrewKind, replace: boolean) {
    change(id, (dataset) => {
      const others = dataset.replaces.filter((other) => other !== kind)
      dataset.replaces = replace ? [...others, kind] : others
    })
  }

  /**
   * What a file held, into a dataset: each entry in place of one with the same name, or added. For each kind the file
   * has, `replace` says whether they're used instead of the game's, or on top of them.
   */
  function importInto(id: string, imported: ImportedData, replace: boolean) {
    for (const kind of kindsIn(imported)) {
      addEntries(id, kind, entriesOf(imported, kind))
      setReplaces(id, kind, replace)
    }
  }

  /**
   * A file as a new dataset of the GM's own: a whole dataset (a copy, with its own id), or one of the game's data files
   * (e.g. traits.json), which becomes a dataset named after the file.
   */
  function importAsDataset(imported: ImportedData, fileName: string, replace: boolean): Homebrew {
    const dataset =
      'dataset' in imported ? add({ ...imported.dataset, replaces: [] }) : create(fileName.replace(/\.json$/i, ''))
    if ('kind' in imported) addEntries(dataset.id, imported.kind, imported.entries)
    for (const kind of kindsIn(imported)) setReplaces(dataset.id, kind, replace)
    return dataset
  }

  return {
    datasets: own,
    find,
    change,
    create,
    add,
    adopt,
    saveEntry,
    removeEntry,
    addEntries,
    remove,
    setReplaces,
    importInto,
    importAsDataset,
  }
}

// ---------- Reading: checked like the game's own files ----------

/** What's in a dataset, read and checked. Entries with mistakes are left out, and the mistakes listed. */
export interface ReadHomebrew {
  weapons: Weapon[]
  spells: Spell[]
  traits: Trait[]
  backgrounds: Background[]
  items: Item[]
  creatures: Creature[]
  personalities: Personality[]
  problems: string[]
}

export const READERS: { [K in HomebrewKind]: (entry: Entry) => ReadHomebrew[K][number] } = {
  weapons: readCard,
  spells: readSpell,
  traits: readTrait,
  backgrounds: readBackground,
  items: readItem,
  creatures: readCreature,
  personalities: readPersonality,
}

export function readHomebrew(dataset: Homebrew): ReadHomebrew {
  const weapons = readEntries(`${dataset.name}, weapons`, dataset.weapons, readCard)
  const spells = readEntries(`${dataset.name}, spells`, dataset.spells, readSpell)
  const traits = readEntries(`${dataset.name}, traits`, dataset.traits, readTrait)
  const backgrounds = readEntries(`${dataset.name}, backgrounds`, dataset.backgrounds, readBackground, sameBackground)
  const items = readEntries(`${dataset.name}, items`, dataset.items, readItem)
  const creatures = readEntries(`${dataset.name}, creatures`, dataset.creatures, readCreature)
  const personalities = readEntries(`${dataset.name}, enemy personalities`, dataset.personalities, readPersonality)
  return {
    weapons: weapons.list,
    spells: spells.list,
    traits: traits.list,
    backgrounds: backgrounds.list,
    items: items.list,
    creatures: creatures.list,
    personalities: personalities.list,
    problems: [weapons, spells, traits, backgrounds, items, creatures, personalities].flatMap((read) => read.problems),
  }
}

/**
 * The weapons and personalities a dataset's creatures can name, and the spells its items and weapons can teach: the
 * game's, with the dataset's on top.
 */
export function namedData(dataset: Homebrew, read = readHomebrew(dataset)) {
  return {
    weapons: withFists(merge(GAME_WEAPONS, read.weapons, sameName, dataset.replaces.includes('weapons'))),
    personalities: merge(GAME_PERSONALITIES, read.personalities, sameName, dataset.replaces.includes('personalities')),
    spells: merge(GAME_SPELLS, read.spells, sameName, dataset.replaces.includes('spells')),
  }
}

/** Weapons, shields and personalities the dataset's creatures name, and spells its items and weapons teach, that aren't there. */
export function crossProblems(dataset: Homebrew, read = readHomebrew(dataset)): string[] {
  const { weapons, personalities, spells } = namedData(dataset, read)
  return [
    ...read.creatures.flatMap((creature) =>
      creatureProblems(creature, `${dataset.name}, creatures, ${creature.name}`, weapons, personalities),
    ),
    ...read.items.flatMap((item) => studySpellProblems(item, `${dataset.name}, items, ${item.name}`, spells)),
    ...read.weapons.flatMap((card) => studySpellProblems(card, `${dataset.name}, weapons, ${card.name}`, spells)),
  ]
}

/** Spells studying it teaches that aren't there. */
function studySpellProblems(thing: Item | Weapon, where: string, spells: Spell[]): string[] {
  return (thing.study?.spells ?? [])
    .filter((name) => !spells.some((spell) => spell.name === name))
    .map((name) => `${where}: it teaches the spell "${name}", which isn't in the game or this dataset`)
}

/** The mistakes in one entry, e.g. while editing it. Empty when it's fine. */
export function entryProblems(kind: HomebrewKind, entry: RawEntry, dataset?: Homebrew): string[] {
  const { list, problems } = readEntries('', [entry], READERS[kind] as (entry: Entry) => { name: string })
  // A creature's weapon and personalities: in the game's data or the dataset's.
  if (kind === 'creatures' && dataset && list[0]) {
    const { weapons, personalities } = namedData(dataset)
    problems.push(...creatureProblems(list[0] as Creature, `, ${list[0].name}`, weapons, personalities))
  }
  // The spells an item or weapon teaches: in the game's data or the dataset's.
  if ((kind === 'items' || kind === 'weapons') && list[0]) {
    const spells = dataset ? namedData(dataset).spells : GAME_SPELLS
    problems.push(...studySpellProblems(list[0] as Item | Weapon, `, ${list[0].name}`, spells))
  }
  // Each starts with where it is in the file (", Tough: "), which says nothing for one entry; inside it
  // (", Boarding axe, Chop: ") only the part inside is kept.
  const where = typeof entry.name === 'string' && entry.name.trim() ? `, ${entry.name}` : ', entry 1'
  return problems.map((problem) => {
    if (problem.startsWith(`${where}: `)) return problem.slice(where.length + 2)
    if (problem.startsWith(`${where}, `)) return problem.slice(where.length + 2)
    return problem
  })
}

/** The game's entries with the dataset's on top: in place of the ones with the same name, and new ones after. */
function merge<T>(game: readonly T[], brew: readonly T[], same: (a: T, b: T) => boolean, replace: boolean): T[] {
  if (replace && brew.length > 0) return [...brew]
  const merged = game.map((entry) => brew.find((other) => same(entry, other)) ?? entry)
  for (const entry of brew) if (!game.some((other) => same(entry, other))) merged.push(entry)
  return merged
}

const sameName = (a: { name: string }, b: { name: string }) => a.name === b.name

/** Fists are always there: they're what you fight with without a weapon. */
function withFists(weapons: Weapon[]): Weapon[] {
  const fists = GAME_WEAPONS.find((card) => card.name === FISTS)
  if (fists && !weapons.some((card) => card.name === FISTS)) weapons.unshift(fists)
  return weapons
}

/** The data with a dataset: the game's, with the dataset on top (or the game's alone, for none). */
export function mergedData(dataset: Homebrew | null | undefined): Omit<ReadHomebrew, 'problems'> {
  if (!dataset) {
    return {
      weapons: GAME_WEAPONS,
      spells: GAME_SPELLS,
      traits: GAME_TRAITS,
      backgrounds: GAME_BACKGROUNDS,
      items: GAME_ITEMS,
      creatures: GAME_CREATURES,
      personalities: GAME_PERSONALITIES,
    }
  }
  const brew = readHomebrew(dataset)
  const replaces = (kind: HomebrewKind) => dataset.replaces.includes(kind)
  return {
    weapons: withFists(merge(GAME_WEAPONS, brew.weapons, sameName, replaces('weapons'))),
    spells: merge(GAME_SPELLS, brew.spells, sameName, replaces('spells')),
    traits: merge(GAME_TRAITS, brew.traits, sameName, replaces('traits')),
    backgrounds: merge(GAME_BACKGROUNDS, brew.backgrounds, sameBackground, replaces('backgrounds')),
    items: merge(GAME_ITEMS, brew.items, sameName, replaces('items')),
    creatures: merge(GAME_CREATURES, brew.creatures, sameName, replaces('creatures')),
    personalities: merge(GAME_PERSONALITIES, brew.personalities, sameName, replaces('personalities')),
  }
}

/** Puts the data in use: the game's, with this dataset on top (or the game's alone, for none). */
export function applyHomebrew(dataset: Homebrew | null | undefined) {
  const data = mergedData(dataset)
  setWeapons(data.weapons)
  setSpells(data.spells)
  setTraits(data.traits)
  setBackgrounds(data.backgrounds)
  setItems(data.items)
  setCreatures(data.creatures)
  setPersonalities(data.personalities)
}

// ---------- Exporting ----------

/** The whole dataset as one file, to keep, share or import elsewhere. */
export function homebrewFile(dataset: Homebrew): string {
  return `${formatJson(homebrewFields(dataset))}\n`
}

/** What goes in a dataset's file, also inside a homebrew or campaign file (logic/campaign/exports). */
export function homebrewFields(dataset: Homebrew) {
  const { id, name, description, replaces, weapons, spells, traits, backgrounds, items, creatures, personalities } = dataset
  return { id, name, description, replaces, weapons, spells, traits, backgrounds, items, creatures, personalities }
}

/** The game's files as they're written, to keep the entries nobody changed exactly as they are. Loaded when needed. */
const GAME_TEXTS: Record<HomebrewKind, () => Promise<{ default: string }>> = {
  weapons: () => import('@/data/json/weapons.json?raw'),
  spells: () => import('@/data/json/spells.json?raw'),
  traits: () => import('@/data/json/traits.json?raw'),
  backgrounds: () => import('@/data/json/backgrounds.json?raw'),
  items: () => import('@/data/json/items.json?raw'),
  creatures: () => import('@/data/json/creatures.json?raw'),
  personalities: () => import('@/data/json/personalities.json?raw'),
}

/** The text of each entry in a file's list, as written: from its { to its }. */
export function entryTexts(text: string): string[] {
  const entries: string[] = []
  let depth = 0
  let start = -1
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (inString) {
      if (char === '\\') i++
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '[' || char === '{') {
      if (depth === 1) start = i
      depth++
    } else if (char === ']' || char === '}') {
      depth--
      if (depth === 1 && start !== -1) {
        entries.push(text.slice(start, i + 1))
        start = -1
      }
    }
  }
  return entries
}

/**
 * One kind, the game's with the dataset's on top, written like the game's own file (e.g. weapons.json): to put in
 * src/data/json, and make the change part of the game. Entries the dataset doesn't change are kept as they're written.
 */
export async function gameFileWith(dataset: Homebrew, kind: HomebrewKind): Promise<string> {
  const same = (a: RawEntry, b: RawEntry) => sameEntry(kind, a, b)
  const brew = dataset[kind]
  if (dataset.replaces.includes(kind) && brew.length > 0) return `${formatJson(brew)}\n`
  const texts = entryTexts((await GAME_TEXTS[kind]()).default.replace(/\r\n/g, '\n'))
  const game = GAME_FILES[kind]
  // Can't tell the written entries apart: written out afresh.
  if (texts.length !== game.length) return `${formatJson(merge(game, brew, same, false))}\n`
  const written = game.map((entry, n) => {
    const changed = brew.find((other) => same(entry, other))
    return changed ? formatJson(changed, 1) : texts[n]
  })
  for (const entry of brew) if (!game.some((other) => same(entry, other))) written.push(formatJson(entry, 1))
  return `[\n${written.map((text) => `  ${text}`).join(',\n')}\n]\n`
}
