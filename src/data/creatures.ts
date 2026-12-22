import { shallowReactive } from 'vue'
import creaturesFile from './json/creatures.json'
import { DATA_PROBLEMS, PROFICIENCY_NAMES, readList, replaceAll, STAT_NAMES, type Entry } from './load'
import { GAME_PERSONALITIES } from './personalities'
import { DIE_SIZES } from './rules'
import { GAME_WEAPONS } from './weapons'
import type { Creature, Personality, Weapon } from '@/types'

// Creatures: data/json/creatures.json, from Rules/World Lore/Other Creatures. What a GM's enemies are made from.
// "weapon" and "shield" are card names (leave out or null for none). "personalities" are the ones it can draw at
// random: none, and it draws from all of them.

export function readCreature(entry: Entry): Creature {
  const creature: Creature = {
    name: entry.text('name'),
    description: entry.text('description'),
    health: entry.number('health', { min: 1 }),
    dice: entry.numbersFrom('dice', DIE_SIZES),
    stats: entry.amounts('stats', STAT_NAMES, 'stat'),
    proficiencies: entry.has('proficiencies') ? entry.amounts('proficiencies', PROFICIENCY_NAMES, 'proficiency') : {},
    weapon: entry.textOrNull('weapon'),
    shield: entry.textOrNull('shield'),
    notes: entry.has('notes') ? entry.texts('notes') : [],
    personalities: entry.has('personalities') ? entry.texts('personalities') : [],
  }
  if (creature.dice.length === 0) entry.fail('"dice" should have at least one die, like [4, 4]')
  return creature
}

/**
 * What a creature names that isn't there: a weapon or shield card, or a personality. Not mistakes in the entry itself,
 * since homebrew can add them, so they're checked against the data in use.
 */
export function creatureProblems(
  creature: Creature,
  where: string,
  weapons: readonly Weapon[],
  personalities: readonly Personality[],
): string[] {
  const problems: string[] = []
  const card = (name: string | null, kind: Weapon['kind']) =>
    name === null || weapons.some((weapon) => weapon.name === name && weapon.kind === kind)
  if (!card(creature.weapon, 'weapon')) problems.push(`${where}: "weapon": there's no weapon card "${creature.weapon}"`)
  if (!card(creature.shield, 'shield')) problems.push(`${where}: "shield": there's no shield card "${creature.shield}"`)
  for (const name of creature.personalities)
    if (!personalities.some((personality) => personality.name === name))
      problems.push(`${where}: "personalities": there's no personality "${name}", so it can't be drawn`)
  return problems
}

/** The game's own creatures. */
export const GAME_CREATURES: Creature[] = readList('creatures.json', creaturesFile, readCreature)

for (const creature of GAME_CREATURES) {
  const where = `creatures.json, ${creature.name}`
  DATA_PROBLEMS.push(...creatureProblems(creature, where, GAME_WEAPONS, GAME_PERSONALITIES))
}

/** The creatures in use: the game's, with homebrew on top when a campaign has some (logic/homebrew/homebrew). */
export const CREATURES = shallowReactive<Creature[]>([])

export function setCreatures(list: readonly Creature[]) {
  replaceAll(CREATURES, list)
}
setCreatures(GAME_CREATURES)

export function findCreature(name: string | null | undefined): Creature | undefined {
  return CREATURES.find((creature) => creature.name === name)
}
