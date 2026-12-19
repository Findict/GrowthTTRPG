import { ref, watch } from 'vue'
import { DEFAULT_LEVELS, MAX_LEVELS, MIN_LEVELS } from '@/data/rules'
import { isDraft } from '@/data/traits'
import { canonicalJson, sha256 } from './hash'
import {
  GAME_FILES,
  keepReceived,
  mergedData,
  READERS,
  sameEntry,
  toHomebrew,
  withoutSecret,
  type Homebrew,
  type RawEntry,
} from '@/logic/homebrew/homebrew'
import { readEntries, type Entry } from '@/data/load'
import { checkedTraitRules, DEFAULT_TRAIT_RULES, describeTraitRules, modeLabel, usedTraitRules, type TraitRules } from './traitRules'
import type { Character, Spell, Trait, Weapon } from '@/types'

// Rulesets: only what decides how a character is made. They're there to check that a character was made with the
// right rules: a campaign's ruleset is its starting levels, how traits are handed out, and what its homebrew gives at
// character creation (Draft traits, backgrounds, and the weapons and spells that can be picked at the start), with
// whether that's used instead of the game's own or on top of it.
// A ruleset has a hash, made from just that: the same rules always give the same hash, and different rules never do.
// The game's own data doesn't count, so an update of the app doesn't change it. Characters are tagged with the hash
// of the ruleset they were made with, so a campaign can tell quickly which can join.
// Players keep rulesets too: the Standard one, built in, any they load from a file, and those of campaigns they joined.

/** The kinds of homebrew that count for making a character. */
export type RulesetKind = 'traits' | 'backgrounds' | 'weapons' | 'spells'
export const RULESET_KINDS: RulesetKind[] = ['traits', 'backgrounds', 'weapons', 'spells']

/** What of a homebrew dataset counts for making a character, as written in the file. */
export type RulesetHomebrew = { replaces: RulesetKind[] } & Record<RulesetKind, RawEntry[]>

/** The numbers a ruleset sets. */
export interface RulesetSettings {
  startingLevels: number
  traits: TraitRules
}

export interface Ruleset extends RulesetSettings {
  /** To show: a campaign's name, or what the file called it. Doesn't count for the hash. */
  name: string
  /** Null: the game's own data alone. */
  homebrew: RulesetHomebrew | null
  /** Worked out from the rest. */
  hash: string
}

/** Whether a homebrew entry can come up when making a character. */
function startable(kind: RulesetKind, read: unknown): boolean {
  switch (kind) {
    case 'traits':
      return isDraft(read as Trait)
    case 'backgrounds':
      return true
    case 'weapons':
      return (read as Weapon).start
    case 'spells':
      return (read as Spell).start
  }
}

/** Entries in an order that doesn't depend on how they were written: by name, then the rest. */
function sortedEntries(kind: RulesetKind, entries: RawEntry[]): RawEntry[] {
  const key = (entry: RawEntry) => `${String(entry.name)}\u0000${kind === 'backgrounds' ? String(entry.kind) : ''}\u0000${canonicalJson(entry)}`
  return entries
    .map((entry) => ({ entry, key: key(entry) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ entry }) => entry)
}

/**
 * What of a dataset counts for making a character: the entries that can come up then, and the ones that take the
 * place of one of the game's (that changes what comes up too). Entries with mistakes are left out, as they are in
 * play. A weapon's GM-only notes on studying it stay out: a ruleset is for players. Null: nothing that counts.
 */
export function creationHomebrew(dataset: Homebrew | null | undefined): RulesetHomebrew | null {
  if (!dataset) return null
  const result: RulesetHomebrew = { replaces: [], traits: [], backgrounds: [], weapons: [], spells: [] }
  for (const kind of RULESET_KINDS) {
    const reader = READERS[kind] as (entry: Entry) => { name: string }
    const replaces = dataset.replaces.includes(kind)
    const kept: RawEntry[] = []
    let readable = 0
    for (const entry of dataset[kind]) {
      const read = readEntries('', [entry], reader).list[0]
      if (!read) continue
      readable++
      const hidesGame = !replaces && GAME_FILES[kind].some((game) => sameEntry(kind, game, entry))
      if (startable(kind, read) || hidesGame) kept.push(kind === 'weapons' ? withoutSecret(entry) : entry)
    }
    // Used instead of the game's only once the dataset has any of that kind (logic/homebrew/homebrew).
    if (replaces && readable > 0) result.replaces.push(kind)
    result[kind] = sortedEntries(kind, kept)
  }
  const empty = result.replaces.length === 0 && RULESET_KINDS.every((kind) => result[kind].length === 0)
  return empty ? null : result
}

/** The hash: only what decides how a character is made. `v`: how it's worked out, should that ever change. */
function hashOf(settings: RulesetSettings, homebrew: RulesetHomebrew | null): string {
  return sha256(
    canonicalJson({ v: 1, startingLevels: settings.startingLevels, traits: usedTraitRules(settings.traits), homebrew }),
  )
}

/** The ruleset of these settings and this homebrew dataset. */
export function rulesetFor(name: string, settings: RulesetSettings, dataset: Homebrew | null | undefined): Ruleset {
  const homebrew = creationHomebrew(dataset)
  const { startingLevels, traits } = settings
  return { name, startingLevels, traits, homebrew, hash: hashOf(settings, homebrew) }
}

/** The game's own data, a random draft (draw 10, pick 3) and 2 starting levels. Outside a campaign, the usual. */
export const STANDARD_RULESET: Ruleset = rulesetFor(
  'Standard',
  { startingLevels: DEFAULT_LEVELS, traits: DEFAULT_TRAIT_RULES },
  null,
)

export const isStandard = (hash: string | undefined) => hash === STANDARD_RULESET.hash

/** The start of the hash, enough to tell rulesets apart by eye: "3f9a1c0e". */
export const shortHash = (hash: string) => hash.slice(0, 8)

/** "Random draft: draw 10 random traits and pick 3. Start at 2 levels. With homebrew." */
export function describeRuleset(ruleset: Ruleset): string {
  const traits = `${modeLabel(ruleset.traits.mode)}: ${describeTraitRules(ruleset.traits)}.`
  const levels = `Start at ${ruleset.startingLevels} levels.`
  return [traits, levels, ruleset.homebrew ? describeRulesetHomebrew(ruleset.homebrew) : 'The game\'s own data.'].join(' ')
}

/** "Homebrew: 3 traits and 1 weapon, instead of the game's traits." */
function describeRulesetHomebrew(homebrew: RulesetHomebrew): string {
  const labels: Record<RulesetKind, [string, string]> = {
    traits: ['trait', 'traits'],
    backgrounds: ['background', 'backgrounds'],
    weapons: ['weapon or shield', 'weapons and shields'],
    spells: ['spell', 'spells'],
  }
  const and = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)
  const counts = RULESET_KINDS.filter((kind) => homebrew[kind].length).map((kind) => {
    const n = homebrew[kind].length
    return `${n} ${labels[kind][n === 1 ? 0 : 1]}`
  })
  const instead = homebrew.replaces.map((kind) => labels[kind][1])
  return `Homebrew: ${and(counts) || 'nothing'}${instead.length ? `, instead of the game's ${and(instead)}` : ''}.`
}

/** The id of the dataset made from a ruleset's homebrew, to make characters with it. */
/** Starts with "ruleset-": useHomebrew().adopt knows it by that. */
export function rulesetDatasetId(ruleset: Ruleset): string | null {
  return ruleset.homebrew ? `ruleset-${ruleset.hash.slice(0, 16)}` : null
}

/** A ruleset's homebrew as a dataset: the data characters made with it use. Null: the game's own data. */
export function rulesetDataset(ruleset: Ruleset): Homebrew | null {
  const id = rulesetDatasetId(ruleset)
  if (!id || !ruleset.homebrew) return null
  return toHomebrew({ id, name: ruleset.name, description: '', ...ruleset.homebrew, updatedAt: '' })
}

/**
 * A ruleset from a file, another browser or an older save: { name, startingLevels, traits, homebrew }, checked, and
 * its hash worked out again. Null if it isn't one.
 */
export function readRuleset(value: unknown): Ruleset | null {
  if (typeof value !== 'object' || value === null) return null
  const given = value as Record<string, unknown>
  const settings = (typeof given.settings === 'object' && given.settings !== null ? given.settings : given) as Record<string, unknown>
  const levels = Math.round(Number(settings.startingLevels))
  if (!Number.isFinite(levels) || typeof settings.traits !== 'object' || settings.traits === null) return null
  const startingLevels = Math.min(MAX_LEVELS, Math.max(MIN_LEVELS, levels))
  const traits = checkedTraitRules(settings.traits)
  const name = typeof given.name === 'string' && given.name.trim() ? given.name.trim() : 'Ruleset'
  const homebrew = typeof given.homebrew === 'object' && given.homebrew !== null ? toHomebrew({ ...given.homebrew }) : null
  return rulesetFor(name, { startingLevels, traits }, homebrew)
}

// ---------- A character and a campaign's data ----------

/** What was taken off a character, because the campaign doesn't have it. */
export interface Removed {
  traits: string[]
  weapons: string[]
  spells: string[]
  backgrounds: string[]
}

/**
 * The character as it can be in a campaign with this homebrew: its traits, weapon and shield, spells and backgrounds
 * that aren't in the campaign's data are taken off. For a character the GM lets in from another ruleset or campaign.
 */
export function fitFor(character: Character, dataset: Homebrew | null | undefined): { character: Character; removed: Removed } {
  const data = mergedData(dataset)
  const traits = new Set(data.traits.map((trait) => trait.name))
  const cards = new Set(data.weapons.map((card) => card.name))
  const spells = new Set(data.spells.map((spell) => spell.name))
  const hasBackground = (name: string, kind: 'childhood' | 'young adult') =>
    !name || data.backgrounds.some((background) => background.name === name && background.kind === kind)
  const removed: Removed = { traits: [], weapons: [], spells: [], backgrounds: [] }
  const keep = (names: string[] | undefined, known: Set<string>, into?: string[]) =>
    names?.filter((name) => {
      if (known.has(name)) return true
      if (into && !into.includes(name)) into.push(name)
      return false
    })

  const fitted: Character = JSON.parse(JSON.stringify(character)) as Character
  fitted.traits = keep(fitted.traits, traits, removed.traits) ?? []
  if (fitted.givenTraits) fitted.givenTraits = keep(fitted.givenTraits, traits)
  if (fitted.weapon && !cards.has(fitted.weapon)) {
    removed.weapons.push(fitted.weapon)
    fitted.weapon = null
  }
  if (fitted.shield && !cards.has(fitted.shield)) {
    removed.weapons.push(fitted.shield)
    fitted.shield = null
  }
  if (fitted.spells) fitted.spells = keep(fitted.spells, spells, removed.spells)
  if (fitted.known) fitted.known = keep(fitted.known, spells, removed.spells)
  if (fitted.learning) {
    fitted.learning = Object.fromEntries(Object.entries(fitted.learning).filter(([name]) => spells.has(name)))
  }
  if (fitted.studiedWeapons) fitted.studiedWeapons = keep(fitted.studiedWeapons, cards)
  if (!hasBackground(fitted.childhood, 'childhood')) {
    removed.backgrounds.push(fitted.childhood)
    fitted.childhood = ''
  }
  if (!hasBackground(fitted.youngAdult, 'young adult')) {
    removed.backgrounds.push(fitted.youngAdult)
    fitted.youngAdult = ''
  }
  return { character: fitted, removed }
}

/** "the traits Tough and Lucky, and the weapon Boarding axe", or "" when nothing is taken off. */
export function describeRemoved(removed: Removed): string {
  const and = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)
  const part = (names: string[], one: string, many: string) =>
    names.length ? `the ${names.length === 1 ? one : many} ${and(names)}` : ''
  const parts = [
    part(removed.traits, 'trait', 'traits'),
    part(removed.weapons, 'weapon', 'weapons'),
    part(removed.spells, 'spell', 'spells'),
    part(removed.backgrounds, 'background', 'backgrounds'),
  ].filter(Boolean)
  // Each part can have an "and" of its own: a comma between them.
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`
}

// ---------- A player's rulesets, saved in the browser ----------

export interface SavedRuleset {
  ruleset: Ruleset
  /** Where it came from, to show: "sea-raiders-ruleset.json", or the campaign's name. */
  from: string
  /** It's a campaign's, joined in a lobby: it's kept up to date while in that lobby. */
  campaignId?: string
  savedAt: string
}

const STORAGE_KEY = 'growth.rulesets'

function load(): SavedRuleset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const list = raw ? (JSON.parse(raw) as Partial<SavedRuleset>[]) : []
    return list.flatMap((saved) => {
      const ruleset = readRuleset(saved.ruleset)
      if (!ruleset) return []
      const kept: SavedRuleset = { ruleset, from: String(saved.from ?? ''), savedAt: String(saved.savedAt ?? '') }
      if (typeof saved.campaignId === 'string') kept.campaignId = saved.campaignId
      return [kept]
    })
  } catch {
    return []
  }
}

const saved = ref<SavedRuleset[]>(load())

watch(saved, (list) => localStorage.setItem(STORAGE_KEY, JSON.stringify(list)), { deep: true })

// The app open in another tab: keep up with its changes, so neither overwrites the other.
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) saved.value = load()
})

/** A ruleset the player has, by hash: the Standard one, or a saved one. */
export function findRuleset(hash: string | null | undefined): Ruleset | undefined {
  if (!hash) return undefined
  if (isStandard(hash)) return STANDARD_RULESET
  return saved.value.find((s) => s.ruleset.hash === hash)?.ruleset
}

export function useRulesets() {
  /**
   * Keeps a ruleset, and the data to make characters with it. A campaign's takes the place of the one it had before
   * (its GM changed the rules), unless drafts were made with that one (`used`): then it stays, no longer the
   * campaign's. The Standard ruleset is always there: it isn't saved again.
   */
  function add(ruleset: Ruleset, from: string, campaignId?: string, used: (hash: string) => boolean = () => false) {
    const dataset = rulesetDataset(ruleset)
    if (dataset) keepReceived(dataset)
    // Out go the same ruleset kept before, and the campaign's earlier one.
    let earlier = false
    const others = saved.value.flatMap((s): SavedRuleset[] => {
      if (s.ruleset.hash === ruleset.hash) return []
      if (!campaignId || s.campaignId !== campaignId) return [s]
      earlier = true
      return used(s.ruleset.hash) ? [{ ruleset: s.ruleset, from: `${s.from}, before its rules changed`, savedAt: s.savedAt }] : []
    })
    if (isStandard(ruleset.hash)) {
      if (earlier || others.length !== saved.value.length) saved.value = others
      return
    }
    // Already kept, just the same: nothing to change. (A campaign's info comes again on every change in the lobby.)
    const same = saved.value.find((s) => s.ruleset.hash === ruleset.hash)
    const unchanged = same && same.from === from && same.campaignId === campaignId && same.ruleset.name === ruleset.name
    if (unchanged && !earlier && others.length + 1 === saved.value.length) return
    const entry: SavedRuleset = { ruleset, from, savedAt: same?.savedAt || new Date().toISOString() }
    if (campaignId) entry.campaignId = campaignId
    saved.value = [...others, entry]
  }

  function remove(hash: string) {
    saved.value = saved.value.filter((s) => s.ruleset.hash !== hash)
  }

  return { saved, add, remove }
}
