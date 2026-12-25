import type { EntryId, Weapon, WeaponAction } from '@/types'
import { loads, needsLoading, throwingSet, thrownBy } from './cardText'

// What a fight leaves on someone until it's over, a character or an enemy: armor that counts less, whether they've been
// hit, a crossbow that has to be reloaded, knives that lie on the ground. Everything here starts fresh in every fight.

export interface FightMarks {
  /** Their armor counts this much less, e.g. after a mace's Dent. */
  armorLess: number
  /** They took damage. */
  hurt: boolean
  /** Someone else on their side did, and the app can't know: outside a lobby, they say so themselves. */
  allyHurt: boolean
  /** They were attacked. */
  attacked: boolean
  /** They spent a die on moving since they were first attacked (Coward). */
  fled: boolean
  /** Cards that have to be loaded before they shoot again, by id. Every fight starts with them loaded. */
  unloaded: string[]
  /** How many knives or the like were thrown and not picked up, by the card's id. */
  thrown: Record<string, number>
  /** Weapons they dropped before taking another one, by id: on the ground, to be picked up. */
  dropped: EntryId<'weapons'>[]
}

export const freshMarks = (): FightMarks => ({
  armorLess: 0,
  hurt: false,
  allyHurt: false,
  attacked: false,
  fled: false,
  unloaded: [],
  thrown: {},
  dropped: [],
})

/** Whether a fight left anything: there's something to clear when it's over. */
export const isMarked = (marks: FightMarks) => JSON.stringify(marks) !== JSON.stringify(freshMarks())

type Card = Pick<Weapon, 'id' | 'ammo' | 'actions' | 'notes'>
type Action = Pick<WeaponAction, 'effect'>

/** How many of a card's knives are still in hand, or null when it isn't a set of things to throw. */
export function leftToThrow(card: Card, marks: FightMarks): number | null {
  const set = throwingSet(card)
  return set && Math.max(0, set.count - (marks.thrown[card.id] ?? 0))
}

/** Why an action can't be used until something is loaded or picked up, or null when it can. */
export function cantUse(card: Card, { effect }: Action, marks: FightMarks): string | null {
  const unloaded = marks.unloaded.includes(card.id)
  if (needsLoading(effect) && unloaded) return 'Not loaded'
  if (loads(effect) && !unloaded) return 'Loaded already'
  const left = leftToThrow(card, marks)
  const takes = thrownBy(effect)
  return left !== null && takes > left ? `Needs ${takes}: you have ${left} left` : null
}

/** What using an action changes: it's shot, loaded or thrown. The same marks when nothing does. */
export function afterUse(card: Card, { effect }: Action, marks: FightMarks): FightMarks {
  const others = marks.unloaded.filter((id) => id !== card.id)
  if (needsLoading(effect)) return { ...marks, unloaded: [...others, card.id] }
  if (loads(effect)) return { ...marks, unloaded: others }
  const takes = throwingSet(card) ? thrownBy(effect) : 0
  return takes ? { ...marks, thrown: { ...marks.thrown, [card.id]: (marks.thrown[card.id] ?? 0) + takes } } : marks
}

/** One knife is back in hand. */
export const pickedUp = (cardId: string, marks: FightMarks): FightMarks => ({
  ...marks,
  thrown: { ...marks.thrown, [cardId]: Math.max(0, (marks.thrown[cardId] ?? 0) - 1) },
})

const count = (value: unknown) => (Number.isFinite(value) ? Math.max(0, Math.round(value as number)) : 0)
const names = (value: unknown) => (Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [])

/** Numbers by id. */
const counts = (value: unknown) =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([id, n]) => [id, count(n)])) : {}

/** From a save, with whatever's missing filled in. */
export function toMarks(value: unknown): FightMarks {
  const saved = (typeof value === 'object' && value !== null ? value : {}) as Partial<FightMarks>
  return {
    armorLess: count(saved.armorLess),
    hurt: saved.hurt === true,
    allyHurt: saved.allyHurt === true,
    attacked: saved.attacked === true,
    fled: saved.fled === true,
    unloaded: names(saved.unloaded),
    thrown: counts(saved.thrown),
    dropped: names(saved.dropped) as EntryId<'weapons'>[],
  }
}
