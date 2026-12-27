import { DEFAULT_LEVELS, experienceForNextLevel, MAX_PROFICIENCY, NO_WEAPON_UNARMED, spellSlotsFor } from '@/data/rules'
import { findBackground } from '@/data/backgrounds'
import { isMagicName, MAGIC_NAMES } from '@/data/magic'
import { findArmor } from '@/data/armors'
import { newId, toId } from '@/data/ids'
import { ALL_PROFICIENCIES } from '@/data/proficiencies'
import { speciesStart } from '@/data/species'
import { findSpell } from '@/data/spells'
import { STATS } from '@/data/stats'
import { findTrait } from '@/data/traits'
import { findCard, FISTS, isUnarmed, moreToLearn, visibleActions } from '@/data/weapons'
import { readInventory, weightOf } from './inventory'
import { takesPoints } from './points'
import type {
  Background,
  Character,
  CharacterSheet,
  DataKind,
  DieSize,
  EntryId,
  EquippedCard,
  MagicName,
  SourceLine,
  Spell,
  StatName,
  Trait,
  Weapon,
} from '@/types'

export { newId }

export function newCharacter(): Character {
  const now = new Date().toISOString()
  return {
    id: newId(),
    name: '',
    species: '',
    childhood: '',
    youngAdult: '',
    traits: [],
    levels: DEFAULT_LEVELS,
    dice: [4, 4],
    weapon: null,
    shield: null,
    armor: null,
    spells: [],
    extraPoints: {},
    experience: {},
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * A character from an older save or file, which has its traits, weapons, spells and backgrounds by name: with the ids
 * that belong to them. One that has ids stays as it is. One in play from before there were inventories gets what a
 * character starts with; a draft's isn't kept (logic/character/inventory).
 */
export function withIds(character: Character): Character {
  const all = <K extends DataKind>(kind: K, list: EntryId<K>[]) => [...new Set(list.map((value) => toId(kind, value)))]
  const { childhood, youngAdult, givenTraits, weapon, shield, spells, known, learning, studiedWeapons } = character
  const updated: Character = {
    ...character,
    childhood: childhood && toId('backgrounds', childhood, 'childhood'),
    youngAdult: youngAdult && toId('backgrounds', youngAdult, 'young adult'),
    traits: all('traits', character.traits ?? []),
    weapon: weapon ? toId('weapons', weapon) : null,
  }
  if (givenTraits) updated.givenTraits = all('traits', givenTraits)
  if (shield) updated.shield = toId('weapons', shield)
  if (isInPlay(character)) updated.inventory = readInventory(character.inventory, updated)
  else delete updated.inventory
  if (spells) updated.spells = all('spells', spells)
  if (known) updated.known = all('spells', known)
  if (learning) {
    updated.learning = Object.fromEntries(Object.entries(learning).map(([spell, units]) => [toId('spells', spell), units]))
  }
  if (studiedWeapons) updated.studiedWeapons = all('weapons', studiedWeapons)
  return updated
}

/** Enough of a character to load it: the rest is filled in, or empty. */
export function isSavedCharacter(value: unknown): value is Character {
  const character = value as Partial<Character> | null
  return typeof character === 'object' && character !== null && typeof character.id === 'string' && Array.isArray(character.dice)
}

/** A plain copy, safe to edit without touching the original. */
export function copyCharacter(character: Character): Character {
  return JSON.parse(JSON.stringify(character)) as Character
}

/**
 * In play in a campaign: tagged with it (logic/lobby/bringing). Only its name can change, then: playing and the GM change the
 * rest. A character that isn't is a draft: a template, edited freely, that can't be played. A copy of it can be.
 */
export function isInPlay(character: Character): boolean {
  return character.campaign !== undefined
}

/**
 * A new character from another, as it was at character creation: a new id, and nothing from play (the traits and things
 * it got, downtime, being given or in play).
 */
export function freshCopy(character: Character): Character {
  const copy = copyCharacter(character)
  const given = new Set(copy.givenTraits ?? [])
  copy.traits = copy.traits.filter((id) => !given.has(id))
  Object.assign(copy, copy.startGear)
  for (const key of [
    'inventory', 'givenTraits', 'known', 'learning', 'experience', 'gained', 'givenBy', 'studiedWeapons', 'startGear', 'campaign',
  ] as const) {
    delete copy[key]
  }
  const now = new Date().toISOString()
  return { ...copy, id: newId(), createdAt: now, updatedAt: now }
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * Works out a character's numbers. Everything starts at 0; then their species, background and traits.
 * Every change is also written down in `sources`, so the sheet can show where a number comes from.
 */
export function computeSheet(character: Character): CharacterSheet {
  const traits = character.traits.map(findTrait).filter((trait): trait is Trait => trait !== undefined)

  let health = 0
  let movement = 0
  const stats = Object.fromEntries(STATS.map((stat) => [stat, 0])) as Record<StatName, number>
  const magic = Object.fromEntries(MAGIC_NAMES.map((name) => [name, 0])) as Record<MagicName, number>
  const proficiencies: Record<string, number> = Object.fromEntries(ALL_PROFICIENCIES.map((p) => [p.name, 0]))
  const isStat = (name: string): name is StatName => name in stats

  const sources: Record<string, SourceLine[]> = { Health: [], Movement: [] }
  for (const stat of STATS) sources[stat] = []
  for (const name of MAGIC_NAMES) sources[name] = []
  for (const p of ALL_PROFICIENCIES) sources[p.name] = []

  /** Whether the name is Health, Movement, a stat, a magic value or a proficiency. Anything else is ignored. */
  const known = (name: string) =>
    name === 'Health' || name === 'Movement' || isStat(name) || isMagicName(name) || name in proficiencies

  function write(name: string, value: number) {
    if (name === 'Health') health = value
    else if (name === 'Movement') movement = value
    else if (isStat(name)) stats[name] = value
    else if (isMagicName(name)) magic[name] = value
    else proficiencies[name] = value
  }

  function read(name: string): number {
    if (name === 'Health') return health
    if (name === 'Movement') return movement
    if (isStat(name)) return stats[name]
    return isMagicName(name) ? magic[name] : proficiencies[name]
  }

  function add(name: string, label: string, amount: number) {
    if (!known(name)) return
    write(name, read(name) + amount)
    sources[name].push({ label, amount, kind: 'add' })
  }

  function set(name: string, label: string, value: number) {
    if (!known(name)) return
    write(name, value)
    sources[name].push({ label, amount: value, kind: 'set' })
  }

  // Species, then subspecies: they set the starting values. A subspecies replaces some of its species' values.
  for (const { label, start } of speciesStart(character.species)) {
    for (const [name, value] of Object.entries(start)) {
      if (!known(name)) continue
      write(name, value)
      sources[name] = [{ label, amount: value, kind: 'base' }]
    }
  }

  // Backgrounds, childhood then young adult: add to proficiencies, and a few to magic values.
  const backgrounds = [findBackground(character.childhood), findBackground(character.youngAdult)].filter(
    (background): background is Background => background !== undefined,
  )
  for (const background of backgrounds) {
    for (const [name, change] of Object.entries(background.mods)) add(name, background.name, change)
  }

  // Made without a weapon: you fight with your fists, and start with more Unarmed (Rules/Equipment/Weapons#Fighting with
  // your fists). Putting a weapon away in play doesn't give it, and getting one doesn't take it.
  if (isUnarmed((character.startGear ?? character).weapon))
    add(findCard(FISTS)?.proficiency ?? 'Unarmed', 'Made without a weapon', NO_WEAPON_UNARMED)

  // Extra points: stats and proficiencies only.
  for (const [name, amount] of Object.entries(character.extraPoints ?? {})) {
    if (amount > 0 && takesPoints(name)) add(name, 'Your points', amount)
  }

  // Levels gained with experience, e.g. by training in downtime: proficiencies only.
  for (const [name, amount] of Object.entries(character.gained ?? {})) {
    if (amount > 0 && name in proficiencies) add(name, 'Experience', amount)
  }

  for (const trait of traits) {
    for (const [name, change] of Object.entries(trait.mods ?? {})) add(name, trait.name, change)
  }
  for (const trait of traits) {
    for (const [name, value] of Object.entries(trait.fixed ?? {})) set(name, trait.name, value)
  }

  // Nothing goes below 0. Proficiencies stop at 20. Magic values have no maximum yet.
  if (health < 0) {
    health = 0
    sources.Health.push({ label: 'Minimum', amount: 0, kind: 'limit' })
  }
  if (movement < 0) {
    movement = 0
    sources.Movement.push({ label: 'Minimum', amount: 0, kind: 'limit' })
  }
  for (const stat of STATS) {
    if (stats[stat] < 0) {
      stats[stat] = 0
      sources[stat].push({ label: 'Minimum', amount: 0, kind: 'limit' })
    }
  }
  for (const name of MAGIC_NAMES) {
    if (magic[name] < 0) {
      magic[name] = 0
      sources[name].push({ label: 'Minimum', amount: 0, kind: 'limit' })
    }
  }
  for (const { name } of ALL_PROFICIENCIES) {
    const limited = clamp(proficiencies[name], 0, MAX_PROFICIENCY)
    if (limited !== proficiencies[name]) {
      proficiencies[name] = limited
      sources[name].push({ label: limited === 0 ? 'Minimum' : 'Maximum', amount: limited, kind: 'limit' })
    }
  }

  const bonusDice: DieSize[] = traits.flatMap((trait) => trait.bonusDice ?? [])

  const cards = withLevels(equippedCards(character), proficiencies, character.studiedWeapons)

  const spells = (character.spells ?? [])
    .map(findSpell)
    .filter((spell): spell is Spell => spell !== undefined)
  const allKnown = knownSpells(character)
    .map(findSpell)
    .filter((spell): spell is Spell => spell !== undefined)

  return {
    stats,
    magic,
    proficiencies,
    sources,
    experience: { ...(character.experience ?? {}) },
    health,
    movement,
    backgrounds,
    traits,
    bonusDice,
    cards,
    armor: findArmor(character.armor) ?? null,
    weight: weightOf(character),
    maxWeight: stats.Strength,
    spells,
    known: allKnown,
    spellSlots: spellSlotsFor(character.levels),
  }
}

/** Prepares these, in place of the whole set. The others stay known. */
export function prepareSpells(character: Character, spells: readonly EntryId<'spells'>[]) {
  character.known = knownSpells(character)
  character.spells = [...spells]
}

/** Every spell the character knows: the prepared ones first. */
export function knownSpells(character: Character): EntryId<'spells'>[] {
  return [...new Set([...(character.spells ?? []), ...(character.known ?? [])])]
}

/**
 * Adds experience to a proficiency. Enough for the next level raises it by 1, as often as it reaches, and the rest
 * carries over (the amount per level is a placeholder: data/rules). Returns the levels gained. A proficiency at the
 * maximum keeps no experience.
 */
export function addExperience(character: Character, proficiency: string, amount: number): number {
  const experience = (character.experience ??= {})
  const gained = (character.gained ??= {})
  let level = computeSheet(character).proficiencies[proficiency]
  if (level === undefined || amount <= 0) return 0
  let total = (experience[proficiency] ?? 0) + amount
  let levels = 0
  while (level < MAX_PROFICIENCY && total >= experienceForNextLevel(level)) {
    total -= experienceForNextLevel(level)
    level++
    levels++
  }
  if (levels) gained[proficiency] = (gained[proficiency] ?? 0) + levels
  experience[proficiency] = level >= MAX_PROFICIENCY ? 0 : total
  return levels
}

/** " Swords goes up, to 4!", after experience gave this many levels. Empty without any. */
export function levelText(proficiency: string, levels: number, character: Character): string {
  if (!levels) return ''
  return ` ${proficiency} goes up${levels > 1 ? ` ${levels} levels` : ''}, to ${computeSheet(character).proficiencies[proficiency]}!`
}

/**
 * The weapon, then the shield. No weapon means your fists, and so does dropping your weapon in a fight:
 * you still have your shield then. A shield only counts next to a 1-hand weapon.
 */
export function equippedCards(character: Character, held: 'hand' | 'dropped' = 'hand'): Weapon[] {
  const weapon = findCard(held !== 'hand' || isUnarmed(character.weapon) ? FISTS : character.weapon)
  const shield = findCard(character.shield)
  const list: Weapon[] = []
  if (weapon?.kind === 'weapon') list.push(weapon)
  if (shield?.kind === 'shield' && canHoldShield(weapon)) list.push(shield)
  // Hidden actions only once they've studied the card.
  return list.map((card) => ({ ...card, actions: visibleActions(card, character.studiedWeapons) }))
}

/**
 * Your proficiency with a card's weapon type unlocks its actions. Damage is on each action. `studied`: the cards the
 * character studied, for the note that there's more to learn on the others.
 */
export function withLevels(
  cards: Weapon[],
  proficiencies: Record<string, number>,
  studied?: EntryId<'weapons'>[],
): EquippedCard[] {
  return cards.map((card) => ({
    card,
    level: proficiencies[card.proficiency] ?? 0,
    moreToLearn: moreToLearn(card, studied),
  }))
}

export function canHoldShield(weapon: Weapon | null): boolean {
  return weapon === null || weapon.hands === 1
}
