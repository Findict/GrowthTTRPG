import { PERSONALITIES } from '@/data/personalities'
import { PROFICIENCY_NAMES, STAT_NAMES } from '@/data/load'
import { newId } from '@/logic/character/character'
import type { Creature } from '@/types'

// Encounters (draft): what a GM prepares for a fight. Kept apart so it's easy to change or remove.
// The enemies in one are made from the campaign's creatures (data/creatures: the game's, with its homebrew on top).
// Each has its own personality (Rules/World Systems/Encounters/Enemy Personalities) and its own changes.

/** One enemy in an encounter. */
export interface EncounterEnemy {
  /** Its own: to tell two goblins apart. */
  id: string
  /** The creature it is, by name. */
  creature: string
  /** How the GM plays it: a personality's name, or null for none yet. */
  personality: string | null
  /** Changes for this one enemy, e.g. { "Health": 2, "Swords": 1 }: to its health, stats and proficiencies. */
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

export function newEncounterEnemy(creature: string): EncounterEnemy {
  return { id: newId(), creature, personality: null, changes: {} }
}

/** What one enemy's changes can be to. */
export const CHANGE_NAMES: readonly string[] = ['Health', ...STAT_NAMES, ...PROFICIENCY_NAMES]

/** One enemy's numbers: its creature's, with its own changes. */
export interface EnemyNumbers {
  health: number
  stats: Record<string, number>
  proficiencies: Record<string, number>
}

export function enemyNumbers(creature: Creature, changes: Record<string, number> = {}): EnemyNumbers {
  const stats = Object.fromEntries(STAT_NAMES.map((stat) => [stat, creature.stats[stat] ?? 0]))
  const proficiencies = { ...creature.proficiencies }
  let health = creature.health
  for (const [name, amount] of Object.entries(changes)) {
    if (name === 'Health') health += amount
    else if (name in stats) stats[name] += amount
    else proficiencies[name] = (proficiencies[name] ?? 0) + amount
  }
  return { health: Math.max(0, health), stats, proficiencies }
}

/**
 * The personalities a creature draws from: its own list, as far as they're in the data. A creature without a list (or
 * whose list has none that are) draws from all of them.
 */
export function drawPool(creature: Creature | undefined): string[] {
  const all = PERSONALITIES.map((personality) => personality.name)
  const own = (creature?.personalities ?? []).filter((name) => all.includes(name))
  return own.length ? own : all
}

/** A personality at random from the creature's pool. Each draw is on its own: two enemies can get the same. */
export function drawPersonality(creature: Creature | undefined): string | null {
  const pool = drawPool(creature)
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null
}

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** An enemy from a save, with whatever's missing filled in. Null if it isn't one. */
export function toEncounterEnemy(value: unknown): EncounterEnemy | null {
  if (!isFields(value) || typeof value.creature !== 'string') return null
  const changes = isFields(value.changes)
    ? Object.fromEntries(Object.entries(value.changes).filter(([, n]) => typeof n === 'number'))
    : {}
  return {
    id: typeof value.id === 'string' && value.id ? value.id : newId(),
    creature: value.creature,
    personality: typeof value.personality === 'string' ? value.personality : null,
    changes: changes as Record<string, number>,
  }
}
