import { shallowReactive } from 'vue'
import spellsFile from './json/spells.json'
import { MAGIC_VALUE_NAMES, PROFICIENCY_NAMES, readList, replaceAll, type Entry } from './load'
import { defaultLearnTime } from './rules'
import { isMagicName, spellColor } from './magic'
import { MAGIC_PROFICIENCIES } from './proficiencies'
import type { CharacterSheet, Spell } from '@/types'

// Spells: data/json/spells.json, from Rules/World Lore/Magic/Spells. How casting works: Rules/Combat/Casting Spells.
// "needs": the proficiencies or magic values you must have to hold the spell. "damage": a number, or null when it
// doesn't deal damage. "cost" can be left out: then it's what the spell needs in magic, added up. "learnTime": the
// downtime time units it takes to learn; left out, it's worked out from the cost (data/rules). "start": false holds a
// spell back at character creation: it can only be learned in play. Left out, it can be picked.

/** What a spell needs in magic, added up: its cost unless the file says otherwise. Fireball needs Fire magic 4: 4 blue. */
function magicNeeded(needs: Record<string, number>): number {
  return Object.entries(needs)
    .filter(([name]) => isMagicName(name) || MAGIC_PROFICIENCIES.includes(name))
    .reduce((sum, [, level]) => sum + level, 0)
}

const NEEDABLE = [...PROFICIENCY_NAMES, ...MAGIC_VALUE_NAMES]

export function readSpell(spell: Entry): Spell {
  const name = spell.text('name')
  const group = spell.text('group')
  const needs = spell.amounts('needs', NEEDABLE, 'proficiency or magic value')
  const cost = spell.has('cost') ? spell.number('cost', { min: 0 }) : magicNeeded(needs)
  return {
    name,
    group,
    needs,
    cost,
    damage: spell.has('damage') ? spell.numberOrNull('damage', { min: 0 }) : null,
    concentration: spell.has('concentration') ? spell.bool('concentration') : false,
    learnTime: spell.has('learnTime') ? spell.number('learnTime', { min: 1 }) : defaultLearnTime(cost),
    start: spell.has('start') ? spell.bool('start') : true,
    description: spell.text('description'),
  }
}

/** The game's own spells. */
export const GAME_SPELLS: Spell[] = readList('spells.json', spellsFile, readSpell)

/** The spells in use: the game's, with homebrew on top when a campaign has some (logic/homebrew/homebrew). */
export const SPELLS = shallowReactive<Spell[]>([])

export function findSpell(name: string): Spell | undefined {
  return SPELLS.find((spell) => spell.name === name)
}

/** The spells in their groups, in the order they're listed. */
export const SPELL_GROUPS = shallowReactive<{ name: string; spells: Spell[] }[]>([])

export function setSpells(list: readonly Spell[]) {
  replaceAll(SPELLS, list)
  const groups: { name: string; spells: Spell[] }[] = []
  for (const spell of list) {
    const group = groups.find((g) => g.name === spell.group)
    if (group) group.spells.push(spell)
    else groups.push({ name: spell.group, spells: [spell] })
  }
  replaceAll(SPELL_GROUPS, groups)
}
setSpells(GAME_SPELLS)

/** Proficiencies and magic values together: what a spell's needs are checked against. */
export type Holdings = Pick<CharacterSheet, 'proficiencies' | 'magic'>

/** What a character is missing to hold a spell, e.g. ["Fire magic 4 (you have 2)"]. Empty when they have it all. */
export function missingNeeds(spell: Spell, holdings: Holdings): string[] {
  const have = (name: string) => (isMagicName(name) ? holdings.magic[name] : holdings.proficiencies[name]) ?? 0
  return Object.entries(spell.needs)
    .filter(([name, level]) => have(name) < level)
    .map(([name, level]) => `${name} ${level} (you have ${have(name)})`)
}

/** The spell's crystal colour: green and yellow magic have their own, every kind of blue magic is blue, mixed is violet. */
export function spellEdge(spell: Spell): string {
  if (spell.group === 'Green magic') return 'green'
  if (spell.group === 'Yellow magic') return 'yellow'
  if (spell.group === 'Mixed') return 'mixed'
  return 'blue'
}

/** "Fire magic 4, Disguise 2" */
export function describeNeeds(spell: Spell): string {
  return Object.entries(spell.needs)
    .map(([name, level]) => `${name} ${level}`)
    .join(', ')
}

/** "4 blue · damage 5 · concentration" */
export function describeCasting(spell: Spell): string {
  const parts = [`${spell.cost} ${spellColor(spell)}`]
  if (spell.damage !== null) parts.push(`damage ${spell.damage}`)
  if (spell.concentration) parts.push('concentration')
  return parts.join(' · ')
}
