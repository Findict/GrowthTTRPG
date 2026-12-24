import { newId, toId } from '@/data/ids'
import { PERSONALITIES } from '@/data/personalities'
import { PROFICIENCY_NAMES, STAT_NAMES } from '@/data/load'
import type { Creature, EntryId } from '@/types'

// Encounters (draft): what a GM prepares for a fight. Kept apart so it's easy to change or remove.
// The enemies in one are made from the campaign's creatures (data/creatures: the game's, and its homebrew's).
// Each has its own name or number, its own personality (Rules/World Systems/Encounters/Enemy Personalities) and its own
// changes.

/** One enemy in an encounter. */
export interface EncounterEnemy {
  /** Its own: to tell two goblins apart. */
  id: string
  /** The creature it is. */
  creature: EntryId<'creatures'>
  /** Its own name, e.g. "Snik". Empty: it goes by a number, like "Goblin 2". */
  name: string
  /** How the GM plays it: a personality, or null for none yet. */
  personality: EntryId<'personalities'> | null
  /** Changes for this one enemy, e.g. { "Health": 2, "Swords": 1 }: to its health, armor, stats and proficiencies. */
  changes: Record<string, number>
}

export interface Encounter {
  id: string
  name: string
  /** A location from the campaign's lore. */
  locationId: string | null
  /** What happens: how it starts, what the players find. */
  setup: string
  enemies: EncounterEnemy[]
  /** For the GM: tactics, what the enemies want, what's to be won. */
  notes: string
}

export function newEncounter(id: string): Encounter {
  return { id, name: '', locationId: null, setup: '', enemies: [], notes: '' }
}

export function newEncounterEnemy(creature: EntryId<'creatures'>, name = ''): EncounterEnemy {
  return { id: newId(), creature, name, personality: null, changes: {} }
}

/** What to call an enemy without a name, by its creature's: "Goblin 2" for the second goblin (`index` 1). */
export const enemyNumber = (creature: string, index: number) => `${creature} ${index + 1}`

/**
 * The names of enemies added together: one gets the name as it is, more get a number too ("Guard 1", "Guard 2"), going
 * on from any that are there. Without a name, none have one.
 */
export function namesFor(name: string, count: number, there: readonly EncounterEnemy[]): string[] {
  const base = name.trim()
  if (!base || count === 1) return Array.from({ length: count }, () => base)
  const numbers = there
    .filter((enemy) => enemy.name.startsWith(`${base} `))
    .map((enemy) => Number(enemy.name.slice(base.length + 1)))
    .filter(Number.isInteger)
  const last = Math.max(0, ...numbers)
  return Array.from({ length: count }, (_, n) => `${base} ${last + n + 1}`)
}

/** What one enemy's changes can be to. */
export const CHANGE_NAMES: readonly string[] = ['Health', 'Armor', ...STAT_NAMES, ...PROFICIENCY_NAMES]

/** One enemy's numbers: its creature's, with its own changes. */
export interface EnemyNumbers {
  health: number
  /** What it takes off the damage of an attack that hits. */
  armor: number
  stats: Record<string, number>
  proficiencies: Record<string, number>
}

export function enemyNumbers(creature: Creature, changes: Record<string, number> = {}): EnemyNumbers {
  const stats = Object.fromEntries(STAT_NAMES.map((stat) => [stat, creature.stats[stat] ?? 0]))
  const proficiencies = { ...creature.proficiencies }
  let { health, armor } = creature
  for (const [name, amount] of Object.entries(changes)) {
    if (name === 'Health') health += amount
    else if (name === 'Armor') armor += amount
    else if (name in stats) stats[name] += amount
    else proficiencies[name] = (proficiencies[name] ?? 0) + amount
  }
  return { health: Math.max(0, health), armor: Math.max(0, armor), stats, proficiencies }
}

/**
 * The personalities a creature draws from: its own list, as far as they're in the data. A creature without a list (or
 * whose list has none that are) draws from all of them.
 */
export function drawPool(creature: Creature | undefined): EntryId<'personalities'>[] {
  const all = PERSONALITIES.map((personality) => personality.id)
  const own = (creature?.personalities ?? []).filter((id) => all.includes(id))
  return own.length ? own : all
}

/** A personality at random from the creature's pool. Each draw is on its own: two enemies can get the same. */
export function drawPersonality(creature: Creature | undefined): EntryId<'personalities'> | null {
  const pool = drawPool(creature)
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null
}

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** An enemy from a save, with whatever's missing filled in. Older ones have creatures by name. Null if it isn't one. */
export function toEncounterEnemy(value: unknown): EncounterEnemy | null {
  if (!isFields(value) || typeof value.creature !== 'string') return null
  const changes = isFields(value.changes)
    ? Object.fromEntries(Object.entries(value.changes).filter(([, n]) => typeof n === 'number'))
    : {}
  return {
    id: typeof value.id === 'string' && value.id ? value.id : newId(),
    creature: toId('creatures', value.creature),
    name: typeof value.name === 'string' ? value.name : '',
    personality: typeof value.personality === 'string' ? toId('personalities', value.personality) : null,
    changes: changes as Record<string, number>,
  }
}
