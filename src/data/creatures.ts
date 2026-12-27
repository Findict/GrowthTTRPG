import { shallowReactive } from 'vue'
import creaturesFile from './json/creatures.json'
import { DATA_PROBLEMS, PROFICIENCY_NAMES, readList, replaceAll, STAT_NAMES, type Entry } from './load'
import { GAME_PERSONALITIES } from './personalities'
import { diceCost, DIE_SIZES, tooManyDice } from './rules'
import { GAME_WEAPONS } from './weapons'
import { linkTo } from './ids'
import type { Creature, DataKind, EntryId, Personality, Weapon } from '@/types'

// Creatures: data/json/creatures.json, from Rules/World Lore/Other Creatures. What a GM's enemies are made from.
// "weapon" and "shield" are the ids of cards (leave out or null for none). "armor" is what it takes off the damage of an
// attack that hits, its hide or what it wears (left out: 0). "personalities" are the ids of the ones it can
// draw at random: none, and it draws from all of them.

export function readCreature(entry: Entry): Creature {
  const creature: Creature = {
    id: entry.id('creatures'),
    name: entry.text('name'),
    description: entry.text('description'),
    health: entry.number('health', { min: 1 }),
    dice: entry.numbersFrom('dice', DIE_SIZES),
    stats: entry.amounts('stats', STAT_NAMES, 'stat'),
    proficiencies: entry.has('proficiencies') ? entry.amounts('proficiencies', PROFICIENCY_NAMES, 'proficiency') : {},
    weapon: entry.link('weapon', 'weapons'),
    shield: entry.link('shield', 'weapons'),
    armor: entry.has('armor') ? entry.number('armor', { min: 0 }) : 0,
    notes: entry.has('notes') ? entry.texts('notes') : [],
    personalities: entry.has('personalities') ? entry.links('personalities', 'personalities') : [],
  }
  if (creature.dice.length === 0) entry.fail('"dice" should have at least one die, like [4, 4]')
  return creature
}

/** A creature's level is what its dice would cost a character (Rules/Characters/Levels). */
export const creatureLevel = (creature: Pick<Creature, 'dice'>) => diceCost(creature.dice)

/** More dice than its level allows, for a character. It can still be used. */
export function creatureDiceProblem(creature: Pick<Creature, 'dice'>): string | null {
  return tooManyDice(creature.dice.length, creatureLevel(creature))
}

/**
 * What isn't right about a creature that can be used all the same: more dice than its level allows, or something it
 * points to that isn't there, a weapon or shield card, or a personality. Those aren't mistakes in the entry itself,
 * since homebrew can add them, so they're checked against the data in use. `nameOf`: what they're called, or were.
 */
export function creatureProblems(
  creature: Creature,
  where: string,
  weapons: readonly Weapon[],
  personalities: readonly Personality[],
  nameOf: (kind: DataKind, id: string) => string = (_kind, id) => id,
): string[] {
  const problems: string[] = []
  const dice = creatureDiceProblem(creature)
  if (dice) problems.push(`${where}: ${dice.charAt(0).toLowerCase()}${dice.slice(1)}`)
  const card = (id: EntryId<'weapons'> | null, kind: Weapon['kind']) =>
    id === null || weapons.some((weapon) => weapon.id === id && weapon.kind === kind)
  if (!card(creature.weapon, 'weapon'))
    problems.push(`${where}: its weapon isn't there: ${nameOf('weapons', creature.weapon ?? '')}`)
  if (!card(creature.shield, 'shield'))
    problems.push(`${where}: its shield isn't there: ${nameOf('weapons', creature.shield ?? '')}`)
  for (const id of creature.personalities)
    if (!personalities.some((personality) => personality.id === id))
      problems.push(`${where}: a personality it can draw isn't there: ${nameOf('personalities', id)}`)
  return problems
}

/** The game's own creatures. In the file, what they point to can be written by name too. */
export const GAME_CREATURES: Creature[] = readList('creatures.json', creaturesFile, readCreature).map((creature) => ({
  ...creature,
  weapon: creature.weapon && linkTo(creature.weapon, GAME_WEAPONS),
  shield: creature.shield && linkTo(creature.shield, GAME_WEAPONS),
  personalities: creature.personalities.map((id) => linkTo(id, GAME_PERSONALITIES)),
}))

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

export function findCreature(id: EntryId<'creatures'> | null | undefined): Creature | undefined {
  return CREATURES.find((creature) => creature.id === id)
}
