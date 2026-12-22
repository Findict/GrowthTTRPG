import { shallowReactive } from 'vue'
import weaponsFile from './json/weapons.json'
import { readStudy } from './items'
import { DATA_PROBLEMS, PROFICIENCY_NAMES, readList, replaceAll, type Entry } from './load'
import type { RollRequirement, Weapon, WeaponAction } from '@/types'

// Weapon and shield cards: data/json/weapons.json, from the rules notes
// Rules/Combat/Attacking/Melee Weapons, Ranged Weapons and Rules/Combat/Defending/Shields.
// Each action unlocks at a proficiency (Rules/Equipment/Weapons#Unlocking actions): a basic weapon at 1, 2, 4, 7, 10
// and 14, bigger and harder ones add a seventh at 18. Damage is the action's own number.
//
// In the file, an action's "roll" is { "dice": "single", "min": 2 } for 🎲 2+, { "dice": "combined", "min": 4 } for
// 🎲🎲 4+, or { "dice": "combined", "opponentPlus": 1 } for 🎲🎲 their roll +1. "perTurn" is a number or "unlimited",
// "damage" a number or null.
//
// A card can be studied in downtime when it has a "study" (as items have it: data/items). Actions with "hidden": true
// are unlocked by studying it: only a character who studied the card sees them.
//
// "start": false holds a card back at character creation: it can only be had in play. Left out, it can be picked.

function readRoll(roll: Entry): RollRequirement {
  const dice = roll.oneOf('dice', ['single', 'combined'] as const)
  if (roll.has('min') === roll.has('opponentPlus')) roll.fail('give either "min" or "opponentPlus"')
  return roll.has('min') ? { dice, min: roll.number('min', { min: 1 }) } : { dice, opponentPlus: roll.number('opponentPlus') }
}

function readAction(action: Entry): WeaponAction {
  return {
    type: action.oneOf('type', ['action', 'reaction'] as const),
    name: action.text('name'),
    unlock: action.number('unlock', { min: 0 }),
    roll: readRoll(action.object('roll')),
    perTurn: action.raw('perTurn') === 'unlimited' ? 'unlimited' : action.number('perTurn', { min: 1 }),
    damage: action.numberOrNull('damage', { min: 0 }),
    effect: action.text('effect'),
    ...(action.has('hidden') && action.bool('hidden') ? { hidden: true } : {}),
  }
}

export function readCard(card: Entry): Weapon {
  const weapon: Weapon = {
    name: card.text('name'),
    kind: card.oneOf('kind', ['weapon', 'shield'] as const),
    proficiency: card.name('proficiency', PROFICIENCY_NAMES, 'proficiency'),
    hands: card.oneOf('hands', [1, 2] as const),
    range: card.oneOf('range', ['close', 'reach', 'short', 'long'] as const),
    actions: card.list('actions').map(readAction),
    start: card.has('start') ? card.bool('start') : true,
  }
  if (card.has('notes')) weapon.notes = card.texts('notes')
  if (card.has('study')) weapon.study = readStudy(card.object('study'))
  if (weapon.actions.some((action) => action.hidden) && !weapon.study)
    card.fail('it has hidden actions, but no "study" to unlock them')
  return weapon
}

/** Whether a card has something to learn by studying it. */
export function canStudy(card: Weapon): boolean {
  return card.study !== undefined
}

/** The actions a character sees on a card: the hidden ones only once they've studied it. */
export function visibleActions(card: Weapon, studied: readonly string[] | undefined): WeaponAction[] {
  return studied?.includes(card.name) ? card.actions : card.actions.filter((action) => !action.hidden)
}

/** Something left to learn on the card for this character: the note "it looks like there is more to learn…". */
export function moreToLearn(card: Weapon, studied: readonly string[] | undefined): boolean {
  return canStudy(card) && !studied?.includes(card.name)
}

/** The game's own cards. */
export const GAME_WEAPONS: Weapon[] = readList('weapons.json', weaponsFile, readCard)

/** What you fight with when you have no weapon, or drop it: always with you. */
export const FISTS = 'Fists'

if (!GAME_WEAPONS.some((card) => card.name === FISTS && card.kind === 'weapon'))
  DATA_PROBLEMS.push(`weapons.json: there's no "${FISTS}" weapon card. Characters without a weapon fight with it.`)

/** The cards in use: the game's, with homebrew on top when a campaign has some (logic/homebrew/homebrew). */
export const WEAPONS = shallowReactive<Weapon[]>([])
export const WEAPON_CARDS = shallowReactive<Weapon[]>([])
export const SHIELD_CARDS = shallowReactive<Weapon[]>([])

export function setWeapons(list: readonly Weapon[]) {
  replaceAll(WEAPONS, list)
  replaceAll(WEAPON_CARDS, list.filter((card) => card.kind === 'weapon'))
  replaceAll(SHIELD_CARDS, list.filter((card) => card.kind === 'shield'))
}
setWeapons(GAME_WEAPONS)

export function findCard(name: string | null | undefined): Weapon | null {
  return WEAPONS.find((card) => card.name === name) ?? null
}

/** Whether this is no weapon at all: nothing picked, or your fists. */
export function isUnarmed(name: string | null | undefined): boolean {
  return !name || name === FISTS
}

/** The actions you can use with this proficiency: those that unlock at it or lower. */
export function unlockedActions(card: Weapon, level: number): WeaponAction[] {
  return card.actions.filter((action) => action.unlock <= level)
}

/** The next action to unlock, or null when everything is. */
export function nextUnlock(card: Weapon, level: number): WeaponAction | null {
  return card.actions.find((action) => action.unlock > level) ?? null
}
