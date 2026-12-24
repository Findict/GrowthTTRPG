import { idFromName } from '@/data/ids'
import { FURY_DAMAGE, PYROMANIAC_DAMAGE } from '@/data/rules'
import type { Character, EntryId, RolledDie, Spell } from '@/types'
import type { FightMarks } from './marks'

// What traits do in a fight (Rules/Characters/Character Creation/Traits), besides their numbers: those are on the sheet
// already. The app knows these traits by their id: they had these names when they got it. A homebrew trait has to say
// what it does to the players.

export const TRAITS = {
  /** Drawing a sheathed weapon costs no die. */
  quickDraw: idFromName('traits', 'Quick Draw'),
  /** Once a day, reroll one check or one energy die. */
  lucky: idFromName('traits', 'Lucky'),
  /** After taking damage: attacks deal 2 more, and no fleeing or defending. */
  battleFury: idFromName('traits', 'Battle Fury'),
  /** Fire deals 2 more. */
  pyromaniac: idFromName('traits', 'Pyromaniac'),
  /** The first time they're attacked, the next die goes on moving away. */
  coward: idFromName('traits', 'Coward'),
  /** No attacking until they or an ally were hit. */
  pacifist: idFromName('traits', 'Pacifist'),
  /** Two or more 1s at the start of a turn: they drop their weapon. */
  butterfingers: idFromName('traits', 'Butterfingers'),
  /** Always moves at half their speed. */
  slowed: idFromName('traits', 'Slowed'),
} satisfies Record<string, EntryId<'traits'>>

type Traits = Pick<Character, 'traits'>

export const hasTrait = ({ traits }: Traits, trait: keyof typeof TRAITS) => traits.includes(TRAITS[trait])

const FIRE = 'Fire magic'
/** A spell that needs fire magic, also next to another kind, like Steam cloud. */
export const isFire = (spell: Pick<Spell, 'group' | 'needs'>) => spell.group === FIRE || FIRE in spell.needs

const isFurious = (character: Traits, marks: FightMarks) => hasTrait(character, 'battleFury') && marks.hurt

/** What an attack or a spell that deals damage deals on top of its own number. */
export function extraDamage(character: Traits, marks: FightMarks, spell?: Pick<Spell, 'group' | 'needs'>): number {
  const fire = spell && isFire(spell) && hasTrait(character, 'pyromaniac') ? PYROMANIAC_DAMAGE : 0
  return fire + (isFurious(character, marks) ? FURY_DAMAGE : 0)
}

/** What something they could do is, for the traits that stop them from doing it. */
export interface Deed {
  /** Spending a die on moving. */
  moves?: boolean
  /** Stopping an attack, on them or on someone else. */
  defends?: boolean
  /** An attack, or a spell aimed at someone. */
  attacks?: boolean
  /** It costs no die, like casting most spells. */
  free?: boolean
}

/** They have to spend their next die on moving away. */
export const mustFlee = (character: Traits, marks: FightMarks) => hasTrait(character, 'coward') && marks.attacked && !marks.fled

/** Why a trait keeps them from doing it now, or null. `allyHurt`: someone else on their side has been hit in this fight. */
export function heldBack(character: Traits, marks: FightMarks, deed: Deed, allyHurt = marks.allyHurt): string | null {
  if (mustFlee(character, marks) && !deed.moves && !deed.free) return 'Coward: your next die goes on moving away'
  if (deed.defends && isFurious(character, marks)) return "Battle Fury: you can't defend"
  if (deed.attacks && hasTrait(character, 'pacifist') && !marks.hurt && !allyHurt)
    return 'Pacifist: not until you or an ally has been hit'
  return null
}

/** Whether this roll makes them drop their weapon. A die that holds a spell wasn't rolled. */
export const fumbles = (character: Traits, rolled: readonly RolledDie[]) =>
  hasTrait(character, 'butterfingers') && rolled.filter((die) => die.value === 1 && !die.locked).length >= 2

/** How far they get: half of it when they're slowed, rounded down. */
export const movementOf = (character: Traits, meters: number) => (hasTrait(character, 'slowed') ? Math.floor(meters / 2) : meters)
