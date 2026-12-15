import { STATS } from '../data/stats'
import type { DieSize } from '../types'

// Encounters (draft): what a GM prepares for a fight. Kept apart so it's easy to change or remove.
// An enemy is a cut-down character: its numbers are set straight, with no backgrounds, traits or levels.
// See the Goblin note in Rules/World Lore/Other Creatures for the shape.

export interface Enemy {
  id: string
  name: string
  /** What it is and how it looks. */
  description: string
  health: number
  dice: DieSize[]
  /** The five stats. */
  stats: Record<string, number>
  /** Only the proficiencies it has. */
  proficiencies: Record<string, number>
  /** A weapon card's name. Null: it fights with its fists (or claws). */
  weapon: string | null
  shield: string | null
  notes: string
}

export interface EncounterEnemy {
  enemyId: string
  count: number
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

/** First guesses: an enemy about as tough as a starting character. */
const NEW_ENEMY_HEALTH = 10
const NEW_ENEMY_STAT = 3

export function newEnemy(id: string): Enemy {
  return {
    id,
    name: '',
    description: '',
    health: NEW_ENEMY_HEALTH,
    dice: [4, 4],
    stats: Object.fromEntries(STATS.map((stat) => [stat, NEW_ENEMY_STAT])),
    proficiencies: {},
    weapon: null,
    shield: null,
    notes: '',
  }
}

export function newEncounter(id: string): Encounter {
  return { id, name: '', locationId: null, setup: '', enemies: [], notes: '' }
}
