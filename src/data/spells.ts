import { shallowReactive } from 'vue'
import spellsFile from './json/spells.json'
import { MAGIC_VALUE_NAMES, PROFICIENCY_NAMES, readList, replaceAll, STAT_NAMES, type Entry } from './load'
import { defaultLearnTime, saveDifficultyFor } from './rules'
import { isMagicName, magicOf, spellColor } from './magic'
import { MAGIC_PROFICIENCIES } from './proficiencies'
import { describeRange, readRange } from './ranges'
import { findTrait, GAME_TRAITS } from './traits'
import { linkTo } from './ids'
import type { CharacterSheet, EntryId, Spell, SpellSave, StatName } from '@/types'

// Spells: data/json/spells.json, from Rules/World Lore/Magic/Spells. How casting works: Rules/Combat/Casting Spells.
// "needs": the proficiencies or magic values you must have to hold the spell. (The magic value it's cast with has to be at
// least its cost too: that doesn't have to be written.) "damage": a number, or null when it
// doesn't deal damage. "range": in meters, 0 for only yourself.
// "save": the stat to resist it with, and "half": true when passing still takes half the damage.
// Left out, it can't be resisted; its "difficulty" can be left out too: then it's worked out from the cost (data/rules).
// "curse": the id of a trait, that whoever doesn't resist it gets. Can be left out.
// "cost" can be left out: then it's what the spell needs in magic, added up. "learnTime": the
// downtime time units it takes to learn; left out, it's worked out from the cost (data/rules). "start": false holds a
// spell back at character creation: it can only be learned in play. Left out, it can be picked.

/** What a spell needs in magic, added up: its cost unless the file says otherwise. Fireball needs Fire magic 4: 4 blue. */
export function magicNeeded(needs: Record<string, number>): number {
  return Object.entries(needs)
    .filter(([name]) => isMagicName(name) || MAGIC_PROFICIENCIES.includes(name))
    .reduce((sum, [, level]) => sum + level, 0)
}

const NEEDABLE = [...PROFICIENCY_NAMES, ...MAGIC_VALUE_NAMES]

function readSave(save: Entry, cost: number, damage: number | null): SpellSave {
  const half = save.has('half') ? save.bool('half') : false
  if (half && damage === null) save.warn('"half" does nothing: the spell deals no damage')
  return {
    stat: save.name('stat', STAT_NAMES, 'stat') as StatName,
    difficulty: save.has('difficulty') ? save.number('difficulty') : saveDifficultyFor(cost),
    half,
  }
}

/** A copy of one of the game's spells from before "range" was in the files has the game's. */
const usualRange = (id: string): number | null => spellsFile.find((spell) => spell.id === id)?.range ?? null

export function readSpell(spell: Entry): Spell {
  const id = spell.id('spells')
  const name = spell.text('name')
  const group = spell.text('group')
  const needs = spell.amounts('needs', NEEDABLE, 'proficiency or magic value')
  const cost = spell.has('cost') ? spell.number('cost', { min: 0 }) : magicNeeded(needs)
  const damage = spell.has('damage') ? spell.numberOrNull('damage', { min: 0 }) : null
  const curse = spell.has('curse') ? spell.link('curse', 'traits') : null
  return {
    id,
    name,
    group,
    needs,
    range: spell.has('range') ? readRange(spell) : usualRange(id),
    cost,
    damage,
    save: spell.has('save') && spell.raw('save') !== null ? readSave(spell.object('save'), cost, damage) : null,
    curse: curse && (linkTo(curse, GAME_TRAITS) as EntryId<'traits'>),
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

export function findSpell(id: EntryId<'spells'>): Spell | undefined {
  return SPELLS.find((spell) => spell.id === id)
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

/**
 * Everything a spell needs: what its entry says, and a magic value of at least its cost, or they could never hold the
 * charge to cast it. Fireball needs Fire magic 4 and Blue magic 4.
 */
export function needsOf(spell: Spell): Record<string, number> {
  const { name } = magicOf(spellColor(spell))
  return { ...spell.needs, [name]: Math.max(spell.needs[name] ?? 0, spell.cost) }
}

/** What a character is missing to hold a spell, e.g. ["Fire magic 4 (you have 2)"]. Empty when they have it all. */
export function missingNeeds(spell: Spell, holdings: Holdings): string[] {
  const have = (name: string) => (isMagicName(name) ? holdings.magic[name] : holdings.proficiencies[name]) ?? 0
  return Object.entries(needsOf(spell))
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

/** "Illusion magic 4, Disguise 2, Blue magic 4" */
export function describeNeeds(spell: Spell): string {
  return Object.entries(needsOf(spell))
    .map(([name, level]) => `${name} ${level}`)
    .join(', ')
}

/** With its sign: "−10", "+2", "0". */
export const signed = (n: number) => (n < 0 ? `−${-n}` : n > 0 ? `+${n}` : '0')

/** Everything that goes onto the d20 of a saving throw against it: its difficulty, and the charge it uses. */
export const saveModifier = (spell: Pick<Spell, 'cost'>, save: SpellSave) => save.difficulty + spell.cost

/** "Dexterity save −6 for half" */
export function describeSave(spell: Pick<Spell, 'cost'>, save: SpellSave): string {
  return `${save.stat} save ${signed(saveModifier(spell, save))}${save.half ? ' for half' : ''}`
}

/** "4 blue · 30 m · damage 5 · Dexterity save −6 for half · concentration" */
export function describeCasting(spell: Spell): string {
  const parts = [`${spell.cost} ${spellColor(spell)}`]
  if (spell.range !== null) parts.push(describeRange(spell.range))
  if (spell.damage !== null) parts.push(`damage ${spell.damage}`)
  if (spell.save) parts.push(describeSave(spell, spell.save))
  if (spell.curse) parts.push(`curse: ${findTrait(spell.curse)?.name ?? 'unknown'}`)
  if (spell.concentration) parts.push('concentration')
  return parts.join(' · ')
}
