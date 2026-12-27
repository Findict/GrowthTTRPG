import { ref, watch } from 'vue'
import armorsFile from '@/data/json/armors.json'
import backgroundsFile from '@/data/json/backgrounds.json'
import creaturesFile from '@/data/json/creatures.json'
import itemsFile from '@/data/json/items.json'
import personalitiesFile from '@/data/json/personalities.json'
import spellsFile from '@/data/json/spells.json'
import traitsFile from '@/data/json/traits.json'
import weaponsFile from '@/data/json/weapons.json'
import { ARMORS, GAME_ARMORS, readArmor, setArmors } from '@/data/armors'
import { BACKGROUNDS, GAME_BACKGROUNDS, readBackground, setBackgrounds } from '@/data/backgrounds'
import { creatureProblems, CREATURES, GAME_CREATURES, readCreature, setCreatures } from '@/data/creatures'
import { idFromName, isId, newId } from '@/data/ids'
import { GAME_ITEMS, ITEMS, readItem, setItems } from '@/data/items'
import { readEntries, type Entry } from '@/data/load'
import { GAME_PERSONALITIES, PERSONALITIES, readPersonality, setPersonalities } from '@/data/personalities'
import { GAME_SPELLS, readSpell, setSpells, SPELLS } from '@/data/spells'
import { GAME_TRAITS, isCurse, readTrait, setTraits, TRAITS } from '@/data/traits'
import { cardItemProblems, FISTS, GAME_WEAPONS, readCard, setWeapons, WEAPONS } from '@/data/weapons'
import { formatJson } from '@/logic/shared/files'
import { loadList, loadRecord, save } from '@/logic/shared/saved'
import type { Armor, Background, BackgroundKind, Creature, DataKind, Item, Personality, Spell, Trait, Weapon } from '@/types'

// Homebrew: a GM's own weapons and shields, armor, spells, traits, backgrounds, items, creatures and enemy personalities,
// together in one dataset (one JSON file). A campaign can use one: the characters made for it use it, and so do its
// encounters and downtime. Players get it with the campaign, all but the creatures and personalities (those are the
// GM's) and what studying something gives that's only for the GM.
// A campaign's settings say, for each kind, whether the dataset's entries come next to the game's own ("vanilla") data,
// or are used instead of it. The dataset itself doesn't.
// Entries are kept just as they're written in the game's files (data/json), so a dataset exports and imports without
// losing anything, and each entry is checked the same way the game's own are. Like those, each has an id (data/ids),
// and points to others by theirs.

export type HomebrewKind = DataKind

export const HOMEBREW_KINDS: { kind: HomebrewKind; label: string; one: string; icon: string; file: string }[] = [
  { kind: 'weapons', label: 'Weapons and shields', one: 'card', icon: '⚔️', file: 'weapons.json' },
  { kind: 'armors', label: 'Armor', one: 'armor', icon: '🪖', file: 'armors.json' },
  { kind: 'spells', label: 'Spells', one: 'spell', icon: '✨', file: 'spells.json' },
  { kind: 'traits', label: 'Traits', one: 'trait', icon: '🧬', file: 'traits.json' },
  { kind: 'backgrounds', label: 'Backgrounds', one: 'background', icon: '🏡', file: 'backgrounds.json' },
  { kind: 'items', label: 'Items', one: 'item', icon: '🎒', file: 'items.json' },
  { kind: 'creatures', label: 'Creatures', one: 'creature', icon: '🐺', file: 'creatures.json' },
  { kind: 'personalities', label: 'Enemy personalities', one: 'personality', icon: '🎭', file: 'personalities.json' },
]

/** Only for the GM: players in a lobby don't get these. */
const GM_ONLY: HomebrewKind[] = ['creatures', 'personalities']

/** An entry as it's written in a data file: { "id": "…", "name": "…", … }. */
export type RawEntry = Record<string, unknown>

type RawEntries = Record<HomebrewKind, RawEntry[]>

export interface Homebrew extends RawEntries {
  id: string
  name: string
  description: string
  updatedAt: string
}

/** A dataset as a campaign or a ruleset uses it. */
export interface UsedHomebrew extends Homebrew {
  /**
   * The kinds whose entries are used instead of the game's: the game's are left out (while the dataset has any of that
   * kind). The others come next to the game's. An entry with the id of one of the game's, from a copy of all of its
   * data, takes its place.
   */
  replaces: HomebrewKind[]
}

/** The game's own entries, as written in its files. */
export const GAME_FILES: Record<HomebrewKind, RawEntry[]> = {
  weapons: weaponsFile as RawEntry[],
  armors: armorsFile as RawEntry[],
  spells: spellsFile as RawEntry[],
  traits: traitsFile as RawEntry[],
  backgrounds: backgroundsFile as RawEntry[],
  items: itemsFile as RawEntry[],
  creatures: creaturesFile as RawEntry[],
  personalities: personalitiesFile as RawEntry[],
}

const isFields = (value: unknown): value is RawEntry => typeof value === 'object' && value !== null && !Array.isArray(value)
const entriesIn = (value: unknown): RawEntry[] => (Array.isArray(value) ? value.filter(isFields) : [])
const KINDS = HOMEBREW_KINDS.map(({ kind }) => kind)

/** A list for each kind. */
const byKind = (list: (kind: HomebrewKind) => RawEntry[]) =>
  Object.fromEntries(KINDS.map((kind) => [kind, list(kind)])) as RawEntries

/** The same entry, whatever it's called now. */
export const sameEntry = (a: RawEntry, b: RawEntry) => a.id === b.id

// ---------- Ids, for entries without ----------
// Older files and saves have none, and neither may ones written by hand: there, everything goes by name.

/** An entry with its id first. Without one it gets the one that belongs to its name: the same every time. */
function withId(kind: HomebrewKind, entry: RawEntry): RawEntry {
  const { id, ...rest } = entry
  if (id !== undefined) return { id: isId(id) ? id.toLowerCase() : id, ...rest }
  // Without a name either, it can't be used, only corrected.
  if (typeof rest.name !== 'string' || !rest.name.trim()) return { id: newId(), ...rest }
  return { id: idFromName(kind, rest.name, kind === 'backgrounds' ? (rest.kind as BackgroundKind) : undefined), ...rest }
}

/**
 * Entries with an id each, pointing to each other by it. A name is looked up in these, then `near`, then the game's. One
 * that nothing has stays a name, so a typo can be shown.
 */
function withIds(entries: RawEntries, near?: RawEntries): RawEntries {
  const own = byKind((kind) => entries[kind].map((entry) => withId(kind, entry)))
  const link = (kind: HomebrewKind, value: unknown): unknown => {
    if (typeof value !== 'string' || !value) return value
    if (isId(value)) return value.toLowerCase()
    const named = [...own[kind], ...(near?.[kind] ?? []), ...GAME_FILES[kind]].find((entry) => entry.name === value)
    return named?.id ?? value
  }
  const links = (kind: HomebrewKind, value: unknown) =>
    Array.isArray(value) ? value.map((one: unknown) => link(kind, one)) : value
  const linked = (entry: RawEntry): RawEntry => {
    const copy = { ...entry }
    if ('weapon' in copy) copy.weapon = link('weapons', copy.weapon)
    if ('shield' in copy) copy.shield = link('weapons', copy.shield)
    if ('ammo' in copy) copy.ammo = link('items', copy.ammo)
    if (isFields(copy.bundle))
      copy.bundle = Object.fromEntries(Object.entries(copy.bundle).map(([item, count]) => [link('items', item), count]))
    if ('personalities' in copy) copy.personalities = links('personalities', copy.personalities)
    if (isFields(copy.study) && 'spells' in copy.study) copy.study = { ...copy.study, spells: links('spells', copy.study.spells) }
    return copy
  }
  return {
    ...own,
    weapons: own.weapons.map(linked),
    items: own.items.map(linked),
    creatures: own.creatures.map(linked),
  }
}

/** One entry with its id, pointing to others by theirs: written by hand, it may not have them yet. */
export function entryWithIds(kind: HomebrewKind, entry: RawEntry, dataset?: Homebrew): RawEntry {
  return withIds(byKind((k) => (k === kind ? [entry] : [])), dataset)[kind][0]
}

/** A dataset from a file, another browser or an older save, with whatever's missing filled in. Null if it isn't one. */
export function toHomebrew(value: unknown): Homebrew | null {
  if (!isFields(value) || !KINDS.some((kind) => Array.isArray(value[kind]))) return null
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  return {
    id: typeof value.id === 'string' && value.id ? value.id : newId(),
    name: name || 'Homebrew',
    description: typeof value.description === 'string' ? value.description : '',
    ...withIds(byKind((kind) => entriesIn(value[kind]))),
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
  }
}

/**
 * The kinds a setting or file says are used instead of the game's. Older files had one "replacesGame" for every kind
 * there was then: armor came later, so they keep the game's.
 */
export function replacedKinds(value: unknown): HomebrewKind[] {
  if (!isFields(value)) return []
  const { replaces } = value
  if (Array.isArray(replaces)) return KINDS.filter((kind) => replaces.includes(kind))
  return value.replacesGame === true ? KINDS.filter((kind) => kind !== 'armors') : []
}

/** A dataset that comes with how it's used: a campaign's, sent to its players, or a ruleset's. */
export function toUsedHomebrew(value: unknown): UsedHomebrew | null {
  const dataset = toHomebrew(value)
  return dataset && { ...dataset, replaces: replacedKinds(value) }
}

/** An entry without its study's GM-only part. */
export function withoutSecret(entry: RawEntry): RawEntry {
  if (!isFields(entry.study) || !('secret' in entry.study)) return entry
  const { secret: _secret, ...study } = entry.study
  return { ...entry, study }
}

/**
 * What players in a lobby get of a campaign's dataset: all but the GM's creatures and personalities, and the GM's own
 * notes on studying items and weapons. (What studying gives, and a weapon's hidden actions, they do get: the app only
 * shows them once studied.) They know it by the campaign: another one can use the same dataset in another way.
 */
export function forPlayers(dataset: UsedHomebrew | null, campaignId: string): UsedHomebrew | null {
  if (!dataset) return null
  return {
    ...dataset,
    id: `campaign-${campaignId}`,
    weapons: dataset.weapons.map(withoutSecret),
    items: dataset.items.map(withoutSecret),
    ...Object.fromEntries(GM_ONLY.map((kind) => [kind, []])),
  }
}

// ---------- Saved in the browser ----------

/** The GM's own datasets. */
const OWN_KEY = 'growth.homebrew'
/** Datasets that came with a campaign joined as a player, or a ruleset, by id: characters made for it need them later too. */
const RECEIVED_KEY = 'growth.homebrew.received'

const loadOwn = () => loadList(OWN_KEY, 'your homebrew', 'Homebrew dataset', toHomebrew)
const loadReceived = () => loadRecord(RECEIVED_KEY, 'Homebrew from a campaign or ruleset', toUsedHomebrew)

const own = ref<Homebrew[]>(loadOwn())
const received = ref<Record<string, UsedHomebrew>>(loadReceived())

watch(own, (list) => save(OWN_KEY, list), { deep: true })
watch(received, (all) => save(RECEIVED_KEY, all), { deep: true })

// The app open in another tab: keep up with its changes, so neither overwrites the other.
window.addEventListener('storage', (event) => {
  if (event.key === OWN_KEY) own.value = loadOwn()
  if (event.key === RECEIVED_KEY) received.value = loadReceived()
})

/** One of the GM's own datasets, by id. */
export function findHomebrew(id: string | null | undefined): Homebrew | undefined {
  return id ? own.value.find((dataset) => dataset.id === id) : undefined
}

/** The dataset a player's character is made with, by id: one that came with a campaign or a ruleset. */
export function findReceived(id: string | null | undefined): UsedHomebrew | null {
  return (id && received.value[id]) || null
}

/** Keeps a dataset that came with a campaign, so characters made for that campaign still show right later. */
export function keepReceived(dataset: UsedHomebrew) {
  const kept = received.value[dataset.id]
  if (kept && JSON.stringify(kept) === JSON.stringify(dataset)) return
  received.value = { ...received.value, [dataset.id]: dataset }
}

// ---------- What things are called ----------

/** The data in use, by kind. */
const IN_USE: Record<HomebrewKind, () => readonly { id: string; name: string }[]> = {
  weapons: () => WEAPONS,
  armors: () => ARMORS,
  spells: () => SPELLS,
  traits: () => TRAITS,
  backgrounds: () => BACKGROUNDS,
  items: () => ITEMS,
  creatures: () => CREATURES,
  personalities: () => PERSONALITIES,
}

/**
 * What something is called, by its id, also when it isn't in the data in use: from any dataset here, or the game.
 * Undefined: it's nowhere (any more).
 */
export function findName(kind: HomebrewKind, id: string): string | undefined {
  const inUse = IN_USE[kind]().find((entry) => entry.id === id)
  if (inUse) return inUse.name
  for (const dataset of [...own.value, ...Object.values(received.value)]) {
    const entry = dataset[kind].find((other) => other.id === id)
    if (entry) return String(entry.name)
  }
  const game = GAME_FILES[kind].find((entry) => entry.id === id)
  return game && String(game.name)
}

/** What something is called, by its id, or "deleted trait" when nothing here knows. A name that never got an id: as it is. */
export function nameOf(kind: HomebrewKind, id: string): string {
  if (!isId(id)) return id
  const one = kind === 'weapons' ? 'weapon' : HOMEBREW_KINDS.find((k) => k.kind === kind)!.one
  return findName(kind, id) ?? `deleted ${one}`
}

/** What a file held: a whole dataset (with how it was used, if it says), or one of the game's data files (a list of one kind). */
export type ImportedData = { dataset: Homebrew; replaces: HomebrewKind[] } | { kind: HomebrewKind; entries: RawEntry[] }
export type Imported = ImportedData | { error: string }

/** The kinds a file has entries of. */
export function kindsIn(imported: ImportedData): HomebrewKind[] {
  if ('kind' in imported) return imported.entries.length ? [imported.kind] : []
  return KINDS.filter((kind) => imported.dataset[kind].length > 0)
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
  if ('type' in first) return 'armors'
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
    // How it was used is one of the campaign's settings. A ruleset, and older files, have it with the homebrew.
    const said = isFields(value.settings) && Array.isArray(value.settings.replaces) ? value.settings : value.homebrew
    return dataset
      ? { dataset, replaces: replacedKinds(said) }
      : { error: `That ${value.growth} file has no homebrew in it.` }
  }
  const dataset = toHomebrew(value)
  return dataset
    ? { dataset, replaces: replacedKinds(value) }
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
    return addAs(newId(), {
      name,
      description: '',
      ...byKind((kind) => (copyGame ? (JSON.parse(JSON.stringify(GAME_FILES[kind])) as RawEntry[]) : [])),
    })
  }

  /** Adds a dataset to the GM's own, under this id. */
  function addAs(id: string, dataset: Omit<Homebrew, 'id' | 'updatedAt'>): Homebrew {
    const { name, description } = dataset
    own.value.push({ id, name, description, ...byKind((kind) => dataset[kind]), updatedAt: new Date().toISOString() })
    return own.value[own.value.length - 1]
  }

  /** Adds an imported dataset as a new one of the GM's own, even if they already have it: a copy, with its own id. */
  const add = (dataset: Homebrew): Homebrew => addAs(newId(), dataset)

  /**
   * A dataset from a ruleset, homebrew or campaign file, as one of the GM's own: the one they have if it's just the
   * same, or else added, keeping its id when that's free (characters and campaigns name their dataset by id). But a
   * ruleset's dataset, named after the ruleset's hash (logic/rulesets/rulesets), gets an id of its own: the GM can change it.
   */
  function adopt(dataset: Homebrew): Homebrew {
    const existing = find(dataset.id)
    if (existing && sameHomebrew(existing, dataset)) return existing
    const keepId = !existing && !dataset.id.startsWith('ruleset-')
    return keepId ? addAs(dataset.id, dataset) : add(dataset)
  }

  /** Puts an entry in: in place of the one with the same id, or `replacing` the one being edited (its id can change too). */
  function saveEntry(id: string, kind: HomebrewKind, entry: RawEntry, replacing = entry) {
    change(id, (dataset) => {
      const list = dataset[kind]
      const at = list.findIndex((existing) => sameEntry(existing, replacing))
      if (at !== -1) list[at] = entry
      else list.push(entry)
    })
  }

  function removeEntry(id: string, kind: HomebrewKind, entry: RawEntry) {
    change(id, (dataset) => {
      dataset[kind] = dataset[kind].filter((existing) => !sameEntry(existing, entry))
    })
  }

  function remove(id: string) {
    own.value = own.value.filter((dataset) => dataset.id !== id)
  }

  /** What a file held, into a dataset: each entry in place of the one with the same id, or added. */
  function importInto(id: string, imported: ImportedData) {
    // A list of one kind can name things from this dataset.
    const entries = withIds(byKind((kind) => entriesOf(imported, kind)), find(id))
    for (const kind of KINDS) for (const entry of entries[kind]) saveEntry(id, kind, entry)
  }

  /**
   * A file as a new dataset of the GM's own: a whole dataset (a copy, with its own id), or one of the game's data files
   * (e.g. traits.json), which becomes a dataset named after the file.
   */
  function importAsDataset(imported: ImportedData, fileName: string): Homebrew {
    if ('dataset' in imported) return add(imported.dataset)
    const dataset = create(fileName.replace(/\.json$/i, ''))
    importInto(dataset.id, imported)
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
    remove,
    importInto,
    importAsDataset,
  }
}

// ---------- Reading: checked like the game's own files ----------

/** What's in a dataset, read and checked. Entries with mistakes are left out, and the mistakes listed. */
export interface ReadHomebrew {
  weapons: Weapon[]
  armors: Armor[]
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
  armors: readArmor,
  spells: readSpell,
  traits: readTrait,
  backgrounds: readBackground,
  items: readItem,
  creatures: readCreature,
  personalities: readPersonality,
}

export function readHomebrew(dataset: Homebrew): ReadHomebrew {
  const weapons = readEntries(`${dataset.name}, weapons`, dataset.weapons, readCard)
  const armors = readEntries(`${dataset.name}, armor`, dataset.armors, readArmor)
  const spells = readEntries(`${dataset.name}, spells`, dataset.spells, readSpell)
  const traits = readEntries(`${dataset.name}, traits`, dataset.traits, readTrait)
  const backgrounds = readEntries(`${dataset.name}, backgrounds`, dataset.backgrounds, readBackground)
  const items = readEntries(`${dataset.name}, items`, dataset.items, readItem)
  const creatures = readEntries(`${dataset.name}, creatures`, dataset.creatures, readCreature)
  const personalities = readEntries(`${dataset.name}, enemy personalities`, dataset.personalities, readPersonality)
  return {
    weapons: weapons.list,
    armors: armors.list,
    spells: spells.list,
    traits: traits.list,
    backgrounds: backgrounds.list,
    items: items.list,
    creatures: creatures.list,
    personalities: personalities.list,
    problems: [weapons, armors, spells, traits, backgrounds, items, creatures, personalities].flatMap((read) => read.problems),
  }
}

/**
 * The weapons and personalities a dataset's creatures can have, the spells its items and weapons can teach, the items its
 * weapons can come with, and the curses its spells can put on someone: the game's and the dataset's.
 */
export function linkableData(dataset: Homebrew, read = readHomebrew(dataset)) {
  return {
    weapons: merge(GAME_WEAPONS, read.weapons),
    personalities: merge(GAME_PERSONALITIES, read.personalities),
    spells: merge(GAME_SPELLS, read.spells),
    items: merge(GAME_ITEMS, read.items),
    traits: merge(GAME_TRAITS, read.traits),
  }
}

/**
 * Weapons, shields and personalities the dataset's creatures have, spells its items and weapons teach, and items its
 * weapons come with, that aren't there. And curses of its spells.
 */
export function crossProblems(dataset: Homebrew, read = readHomebrew(dataset)): string[] {
  const { weapons, personalities, spells, items, traits } = linkableData(dataset, read)
  return [
    ...read.creatures.flatMap((creature) =>
      creatureProblems(creature, `${dataset.name}, creatures, ${creature.name}`, weapons, personalities, nameOf),
    ),
    ...read.items.flatMap((item) => studySpellProblems(item, `${dataset.name}, items, ${item.name}`, spells)),
    ...read.weapons.flatMap((card) => studySpellProblems(card, `${dataset.name}, weapons, ${card.name}`, spells)),
    ...read.spells.flatMap((spell) => curseProblems(spell, `${dataset.name}, spells, ${spell.name}`, traits)),
    ...read.weapons.flatMap((card) => cardItemProblems(card, `${dataset.name}, weapons, ${card.name}`, items, nameOf)),
  ]
}

/** Spells studying it teaches that aren't there. */
function studySpellProblems(thing: Item | Weapon, where: string, spells: Spell[]): string[] {
  return (thing.study?.spells ?? [])
    .filter((id) => !spells.some((spell) => spell.id === id))
    .map((id) => `${where}: a spell it teaches isn't there: ${nameOf('spells', id)}`)
}

/** The curse a spell puts on someone isn't there, or isn't a curse. */
function curseProblems({ curse }: Spell, where: string, traits: Trait[]): string[] {
  if (!curse || traits.some((trait) => trait.id === curse && isCurse(trait))) return []
  return [`${where}: its curse isn't there, or isn't a curse: ${nameOf('traits', curse)}`]
}

/** The mistakes in one entry, e.g. while editing it. Empty when it's fine. */
export function entryProblems(kind: HomebrewKind, entry: RawEntry, dataset?: Homebrew): string[] {
  const { list, problems } = readEntries('', [entry], READERS[kind] as (entry: Entry) => { id: string; name: string })
  // A creature's weapon and personalities: in the game's data or the dataset's.
  if (kind === 'creatures' && dataset && list[0]) {
    const { weapons, personalities } = linkableData(dataset)
    problems.push(...creatureProblems(list[0] as Creature, `, ${list[0].name}`, weapons, personalities, nameOf))
  }
  if (kind === 'spells' && list[0])
    problems.push(...curseProblems(list[0] as Spell, `, ${list[0].name}`, dataset ? linkableData(dataset).traits : GAME_TRAITS))
  // The spells an item or weapon teaches, and the items a weapon comes with: in the game's data or the dataset's.
  if ((kind === 'items' || kind === 'weapons') && list[0]) {
    const { spells, items } = dataset ? linkableData(dataset) : { spells: GAME_SPELLS, items: GAME_ITEMS }
    problems.push(...studySpellProblems(list[0] as Item | Weapon, `, ${list[0].name}`, spells))
    if (kind === 'weapons') problems.push(...cardItemProblems(list[0] as Weapon, `, ${list[0].name}`, items, nameOf))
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

/** The game's entries and the dataset's: in place of the ones with the same id, and the others after. Or only the dataset's. */
function merge<T extends { id?: unknown }>(game: readonly T[], brew: readonly T[], replace = false): T[] {
  if (replace && brew.length > 0) return [...brew]
  const merged = game.map((entry) => brew.find((other) => other.id === entry.id) ?? entry)
  for (const entry of brew) if (!game.some((other) => other.id === entry.id)) merged.push(entry)
  return merged
}

/** Fists are always there: they're what you fight with without a weapon. */
function withFists(weapons: Weapon[]): Weapon[] {
  const fists = GAME_WEAPONS.find((card) => card.id === FISTS)
  if (fists && !weapons.some((card) => card.id === FISTS)) weapons.unshift(fists)
  return weapons
}

/** The data with a dataset: the game's and the dataset's (or the game's alone, for none). */
export function mergedData(dataset: UsedHomebrew | null): Omit<ReadHomebrew, 'problems'> {
  if (!dataset) {
    return {
      weapons: GAME_WEAPONS,
      armors: GAME_ARMORS,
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
    weapons: withFists(merge(GAME_WEAPONS, brew.weapons, replaces('weapons'))),
    armors: merge(GAME_ARMORS, brew.armors, replaces('armors')),
    spells: merge(GAME_SPELLS, brew.spells, replaces('spells')),
    traits: merge(GAME_TRAITS, brew.traits, replaces('traits')),
    backgrounds: merge(GAME_BACKGROUNDS, brew.backgrounds, replaces('backgrounds')),
    items: merge(GAME_ITEMS, brew.items, replaces('items')),
    creatures: merge(GAME_CREATURES, brew.creatures, replaces('creatures')),
    personalities: merge(GAME_PERSONALITIES, brew.personalities, replaces('personalities')),
  }
}

/** Puts the data in use: the game's and this dataset's (or the game's alone, for none). */
export function applyHomebrew(dataset: UsedHomebrew | null) {
  const data = mergedData(dataset)
  setWeapons(data.weapons)
  setArmors(data.armors)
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
  const { id, name, description } = dataset
  return { id, name, description, ...byKind((kind) => dataset[kind]) }
}

/** The game's files as they're written, to keep the entries nobody changed exactly as they are. Loaded when needed. */
const GAME_TEXTS: Record<HomebrewKind, () => Promise<{ default: string }>> = {
  weapons: () => import('@/data/json/weapons.json?raw'),
  armors: () => import('@/data/json/armors.json?raw'),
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
 * One kind, the game's and the dataset's (or only the dataset's: `replace`), written like the game's own file (e.g.
 * weapons.json): to put in src/data/json, and make the change part of the game. Entries the dataset doesn't change are
 * kept as they're written.
 */
export async function gameFileWith(dataset: Homebrew, kind: HomebrewKind, replace: boolean): Promise<string> {
  const brew = dataset[kind]
  if (replace && brew.length > 0) return `${formatJson(brew)}\n`
  const texts = entryTexts((await GAME_TEXTS[kind]()).default.replace(/\r\n/g, '\n'))
  const game = GAME_FILES[kind]
  // Can't tell the written entries apart: written out afresh.
  if (texts.length !== game.length) return `${formatJson(merge(game, brew))}\n`
  const written = game.map((entry, n) => {
    const changed = brew.find((other) => sameEntry(entry, other))
    return changed ? formatJson(changed, 1) : texts[n]
  })
  for (const entry of brew) if (!game.some((other) => sameEntry(entry, other))) written.push(formatJson(entry, 1))
  return `[\n${written.map((text) => `  ${text}`).join(',\n')}\n]\n`
}
