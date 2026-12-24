import type { Weapon, WeaponAction } from '@/types'

// What a card's words mean to the app. The effects on weapon cards are written for people ("Hit, ignores 2 armor"), and a
// GM's homebrew cards are too, so the few that the app follows by itself are read from the text here. Anything else on a
// card is for the players and the GM to do.
//
// - "ignores 2 armor", "ignores all armor": that much of the armor doesn't count against it.
// - "their armor counts 1 less for the rest of the fight".
// - "Needs a loaded bolt" and "Loads a bolt": a card with those is loaded when a fight starts, and shoots once per loading.
// - "Uses up a knife", "Uses up two knives": the card is a set of things to throw. How many there are is in its notes:
//   "A belt of four knives".

/** More than any armor has. */
export const ALL_ARMOR = 99

const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']

/** "two", "a" or "12" as a number, or 0 when it isn't one. */
function countIn(word: string | undefined): number {
  if (!word) return 0
  if (/^an?$/i.test(word)) return 1
  return /^\d+$/.test(word) ? Number(word) : Math.max(0, COUNTS.indexOf(word.toLowerCase()))
}

/** How many points of armor an attack ignores. */
export function ignoredArmor(effect: string): number {
  const amount = /\bignores (all|\d+) (?:of (?:the|their) )?armor/i.exec(effect)?.[1]
  return amount?.toLowerCase() === 'all' ? ALL_ARMOR : countIn(amount)
}

/** How much less whoever it hits has from their armor, for the rest of the fight. */
export const loweredArmor = (effect: string) => countIn(/\barmor counts (\w+) less/i.exec(effect)?.[1])

export const needsLoading = (effect: string) => /\bneeds an? loaded\b/i.test(effect)
export const loads = (effect: string) => /(^|\. )loads an? \w+/i.test(effect)

/** How many of the things on the card it throws, e.g. 2 knives. */
export const thrownBy = (effect: string) => countIn(/\buses up (\w+) \w+/i.exec(effect)?.[1])

/** A set of things to throw: how many there are, and what one is called. Null: the card isn't one. */
export function throwingSet(card: Pick<Weapon, 'ammo' | 'actions' | 'notes'>): { count: number; one: string } | null {
  // With an "ammo", that's what it uses up: something in the inventory.
  if (card.ammo) return null
  const thrown = card.actions.filter((action) => thrownBy(action.effect) > 0)
  if (thrown.length === 0) return null
  const one = thrown.map(({ effect }) => /\buses up an? (\w+)/i.exec(effect)?.[1]).find(Boolean) ?? 'piece'
  const said = (card.notes ?? []).map((note) => countIn(/\b(?:of|with) (\w+) \w+/i.exec(note)?.[1])).find((n) => n > 0)
  return { count: said ?? Math.max(...thrown.map(({ effect }) => thrownBy(effect))), one }
}

/** The card has to be loaded to shoot with it. */
export const isLoadable = (card: { actions: readonly Pick<WeaponAction, 'effect'>[] }) =>
  card.actions.some((action) => needsLoading(action.effect))
