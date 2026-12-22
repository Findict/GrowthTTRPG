import { shallowReactive } from 'vue'
import weaponsFile from './json/weapons.json'
import { findItem, GAME_ITEMS, readStudy } from './items'
import { DATA_PROBLEMS, PROFICIENCY_NAMES, readList, replaceAll, type Entry } from './load'
import { idFromName, linkTo } from './ids'
import type { DataKind, EntryId, Item, ItemCount, RollRequirement, Weapon, WeaponAction } from '@/types'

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
// "weight" counts towards what someone can carry (Rules/Equipment/Inventory#Weight).
//
// "bundle" is what comes with it at character creation, { "<an item's id>": 20 }, and "ammo" the id of the item its
// attacks use up (Rules/Equipment/Weapons#Ammunition). An action that deals damage uses up one, and others none, unless
// it has an "ammo" of its own: how many.

function readRoll(roll: Entry): RollRequirement {
  const dice = roll.oneOf('dice', ['single', 'combined'] as const)
  if (roll.has('min') === roll.has('opponentPlus')) roll.fail('give either "min" or "opponentPlus"')
  return roll.has('min') ? { dice, min: roll.number('min', { min: 1 }) } : { dice, opponentPlus: roll.number('opponentPlus') }
}

/** `usesAmmo`: the card's attacks use something up. */
function readAction(action: Entry, usesAmmo: boolean): WeaponAction {
  const damage = action.numberOrNull('damage', { min: 0 })
  const ammo = action.has('ammo') ? action.number('ammo', { min: 0 }) : damage === null ? 0 : 1
  if (ammo > 0 && action.has('ammo') && !usesAmmo) action.warn('it has an "ammo", but the card doesn\'t say which item that is')
  return {
    type: action.oneOf('type', ['action', 'reaction'] as const),
    name: action.text('name'),
    unlock: action.number('unlock', { min: 0 }),
    roll: readRoll(action.object('roll')),
    perTurn: action.raw('perTurn') === 'unlimited' ? 'unlimited' : action.number('perTurn', { min: 1 }),
    damage,
    ammo: usesAmmo ? ammo : 0,
    effect: action.text('effect'),
    ...(action.has('hidden') && action.bool('hidden') ? { hidden: true } : {}),
  }
}

/**
 * For a card that doesn't say its weight, what it comes with or what it uses up, as older files don't: what the game's
 * card it takes the place of has. Any other weighs 1, as most do, and has neither of the others.
 */
export function usualFor(id: string): Pick<Weapon, 'weight' | 'bundle' | 'ammo'> {
  const card = (weaponsFile as { id: string; weight: number; bundle?: Record<string, number>; ammo?: string }[]).find(
    (other) => other.id === id,
  )
  return {
    weight: card?.weight ?? 1,
    bundle: Object.entries(card?.bundle ?? {}).map(([item, count]) => ({ id: linkTo(item, GAME_ITEMS), count }) as ItemCount),
    ammo: card?.ammo ? (linkTo(card.ammo, GAME_ITEMS) as EntryId<'items'>) : null,
  }
}

export function readCard(card: Entry): Weapon {
  const id = card.id('weapons')
  const usual = usualFor(id)
  // In the game's own files, items can be written by name too.
  const item = (link: EntryId<'items'>) => linkTo(link, GAME_ITEMS) as EntryId<'items'>
  const link = card.has('ammo') ? card.link('ammo', 'items') : usual.ammo
  const ammo = link && item(link)
  const weapon: Weapon = {
    id,
    name: card.text('name'),
    kind: card.oneOf('kind', ['weapon', 'shield'] as const),
    proficiency: card.name('proficiency', PROFICIENCY_NAMES, 'proficiency'),
    hands: card.oneOf('hands', [1, 2] as const),
    range: card.oneOf('range', ['close', 'reach', 'short', 'long'] as const),
    weight: card.has('weight') ? card.number('weight', { min: 0, whole: false }) : usual.weight,
    bundle: card.has('bundle') ? card.counts('bundle', 'items').map((of) => ({ ...of, id: item(of.id) })) : usual.bundle,
    ammo,
    actions: card.list('actions').map((action) => readAction(action, ammo !== null)),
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
export function visibleActions(card: Weapon, studied: readonly EntryId<'weapons'>[] | undefined): WeaponAction[] {
  return studied?.includes(card.id) ? card.actions : card.actions.filter((action) => !action.hidden)
}

/** Something left to learn on the card for this character: the note "it looks like there is more to learn…". */
export function moreToLearn(card: Weapon, studied: readonly EntryId<'weapons'>[] | undefined): boolean {
  return canStudy(card) && !studied?.includes(card.id)
}

/** What a card's attacks use up. Undefined: nothing, or something the data in use doesn't have. */
export const ammoOf = (card: Weapon): Item | undefined => findItem(card.ammo)

/** Items a card comes with, or uses up, that aren't there. */
export function cardItemProblems(
  card: Weapon,
  where: string,
  items: readonly Item[],
  nameOf: (kind: DataKind, id: string) => string = (_kind, id) => id,
): string[] {
  const isGone = (id: string) => !items.some((item) => item.id === id)
  return [
    ...card.bundle.filter(({ id }) => isGone(id)).map(({ id }) => `${where}: an item it comes with isn't there: ${nameOf('items', id)}`),
    ...(card.ammo && isGone(card.ammo) ? [`${where}: the item its attacks use up isn't there: ${nameOf('items', card.ammo)}`] : []),
  ]
}

/** The game's own cards. */
export const GAME_WEAPONS: Weapon[] = readList('weapons.json', weaponsFile, readCard)
DATA_PROBLEMS.push(...GAME_WEAPONS.flatMap((card) => cardItemProblems(card, `weapons.json, ${card.name}`, GAME_ITEMS)))

/** What you fight with when you have no weapon, or drop it: always with you. */
export const FISTS = idFromName('weapons', 'Fists')

if (!GAME_WEAPONS.some((card) => card.id === FISTS && card.kind === 'weapon'))
  DATA_PROBLEMS.push(`weapons.json: there's no weapon card with the id of Fists, ${FISTS}. Characters without a weapon fight with it.`)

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

export function findCard(id: EntryId<'weapons'> | null | undefined): Weapon | null {
  return WEAPONS.find((card) => card.id === id) ?? null
}

/** Whether this is no weapon at all: nothing picked, or your fists. */
export function isUnarmed(id: EntryId<'weapons'> | null | undefined): boolean {
  return !id || id === FISTS
}

/** The actions you can use with this proficiency: those that unlock at it or lower. */
export function unlockedActions(card: Weapon, level: number): WeaponAction[] {
  return card.actions.filter((action) => action.unlock <= level)
}

/** The next action to unlock, or null when everything is. */
export function nextUnlock(card: Weapon, level: number): WeaponAction | null {
  return card.actions.find((action) => action.unlock > level) ?? null
}
