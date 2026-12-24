import { findCard, isUnarmed } from '@/data/weapons'
import { nameOf } from '@/logic/homebrew/homebrew'
import type { Carried, Character, EntryId, Thing } from '@/types'
import { throwingSet } from './cardText'
import { countOf, describeThing, equip, gearOf, inventoryOf, takeThing } from './inventory'
import { freshMarks, pickedUp, type FightMarks } from './marks'
import { log, snap, type Play, type TurnEntry } from './play'
import { useWeaponState, type WeaponState } from './playState'
import { changeCharacter } from './storage'
import { hasTrait } from './traitEffects'

// What someone does with the things they have during a fight (Rules/Equipment/Weapons#Fighting with your fists and
// #Switching weapons, and Rules/Equipment/Inventory#Weight): dropping, sheathing, drawing and picking up weapons, and
// leaving things behind when they carry too much.

/** Something to do with a weapon. It costs any one die, unless it's free. */
export interface WeaponMove {
  key: string
  name: string
  /** In this turn's list, when it's free: "Dropped your Mace". */
  done: string
  effect: string
  free: boolean
  /** Where the weapon at hand is afterwards. */
  to: WeaponState
  /** Another weapon, that they carry: it's the one at hand then. */
  take?: EntryId<'weapons'>
  /** A thrown knife, by its card. */
  pickUp?: EntryId<'weapons'>
}

/** Everything they can do with their weapons now. */
export function weaponMoves(character: Character, state: WeaponState, marks: FightMarks = freshMarks()): WeaponMove[] {
  const free = hasTrait(character, 'quickDraw')
  const drawCosts = free ? '' : 'Any die: '
  const own = isUnarmed(character.weapon) ? null : findCard(character.weapon)
  const shield = gearOf(character).shield !== null
  const moves: WeaponMove[] = []
  if (own && state === 'hand') {
    const what = shield ? `${own.name} and shield` : own.name
    moves.push(
      { key: 'weapon/drop', name: `Drop your ${own.name}`, done: `Dropped your ${own.name}`, effect: 'Free. Picking it up again costs a die.', free: true, to: 'dropped' },
      {
        key: 'weapon/sheathe', name: `Sheathe your ${what}`, done: `Sheathed your ${what}`, free: false, to: 'sheathed',
        effect: `Any die: put it away${shield ? ', with your shield' : ''}. Then you fight with your fists, or draw another weapon.`,
      },
    )
    const set = throwingSet(own)
    const thrown = marks.thrown[own.id] ?? 0
    if (set && thrown > 0)
      moves.push({
        key: 'weapon/pick-up-thrown', name: `Pick up a ${set.one}`, done: `Picked up a ${set.one}`, free: false, to: 'hand', pickUp: own.id,
        effect: `Any die, next to where it landed. ${thrown} thrown.`,
      })
    return moves
  }
  if (own && state === 'dropped')
    moves.push({ key: 'weapon/pick-up', name: `Pick up your ${own.name}`, done: `Picked up your ${own.name}`, effect: 'Any die: stand next to it, and have it back in your hands.', free: false, to: 'hand' })
  if (own && state === 'sheathed')
    moves.push({
      key: 'weapon/draw', name: `Draw your ${own.name}`, done: `Drew your ${own.name}`, free, to: 'hand',
      effect: `${drawCosts}have it back in your hands${shield ? ', with your shield' : ''}.`,
    })
  // Hands free: any other weapon they carry, or dropped before.
  for (const thing of inventoryOf(character)) {
    if (thing.kind !== 'weapons') continue
    const card = findCard(thing.id)
    if (card?.kind !== 'weapon' || isUnarmed(card.id)) continue
    const onGround = marks.dropped.filter((id) => id === card.id).length
    const { name } = card
    const aside = card.hands === 2 && shield ? ' It takes 2 hands: your shield goes away.' : ''
    const base = { to: 'hand', take: card.id } as const
    if (thing.count > onGround)
      moves.push({ ...base, key: `weapon/draw/${card.id}`, name: `Draw your ${name}`, done: `Drew your ${name}`, effect: `${drawCosts}fight with it from now.${aside}`, free })
    if (onGround > 0)
      moves.push({ ...base, key: `weapon/pick-up/${card.id}`, name: `Pick up your ${name}`, done: `Picked up your ${name}`, effect: `Any die: stand next to it, and fight with it from now.${aside}`, free: false })
  }
  return moves
}

/** Does it, and notes in the entry what Undo needs to put back. */
export function doWeaponMove({ id, marks }: Play, character: Character, move: WeaponMove, entry: Omit<TurnEntry, 'id'>) {
  const state = useWeaponState(id)
  if (move.pickUp) {
    entry.marksBefore = snap(marks)
    Object.assign(marks, pickedUp(move.pickUp, marks))
    return
  }
  entry.weaponBefore = state.value
  const { take } = move
  if (take) {
    const before = gearOf(character)
    entry.gearBefore = before
    entry.marksBefore = snap(marks)
    // From the ground, it isn't there any more; and the one that was dropped stays where it is.
    if (move.key.startsWith('weapon/pick-up')) marks.dropped.splice(marks.dropped.indexOf(take), 1)
    if (before.weapon && state.value === 'dropped') marks.dropped.push(before.weapon)
    changeCharacter(id, (copy) => equip(copy, { kind: 'weapons', id: take }))
  }
  state.value = move.to
}

/** A move that costs nothing: straight onto this turn's list. */
export function freeWeaponMove(play: Play, character: Character, move: WeaponMove) {
  const entry: Omit<TurnEntry, 'id'> = { key: move.key, name: move.done, dice: [], ability: false }
  doWeaponMove(play, character, move, entry)
  log(play.turn, entry)
}

// ---------- Carrying too much ----------

/** How much more they carry than they can: 0 when it's fine. What lies on the ground isn't carried. */
export function tooMuchBy(sheet: { weight: number; maxWeight: number }, character: Character, state: WeaponState = 'hand', marks: FightMarks = freshMarks()): number {
  // Dropped, but handed over or taken since: not theirs any more.
  const dropped = [...new Set(marks.dropped)].flatMap((id) => {
    const there = Math.min(marks.dropped.filter((other) => other === id).length, countOf(character, { kind: 'weapons', id }))
    return Array.from({ length: there }, () => id)
  })
  const ground = [...dropped, ...(state === 'dropped' && character.weapon ? [character.weapon] : [])]
  const lies = ground.reduce((sum, id) => sum + describeThing({ kind: 'weapons', id }).weight, 0)
  return Math.max(0, Number((sheet.weight - lies - sheet.maxWeight).toFixed(2)))
}

/** Leaves things behind, for good; but Undo gives them back this turn. */
export function leaveBehind(play: Play, character: Character, thing: Thing, count = 1) {
  const left: Carried = { ...thing, count }
  const entry: Omit<TurnEntry, 'id'> = {
    key: 'event/left', name: `Left behind: ${count > 1 ? `${count} × ` : ''}${thingName(thing)}`, dice: [], ability: false, left, gearBefore: gearOf(character),
  }
  let done = false
  let unarmed = false
  changeCharacter(play.id, (copy) => {
    done = takeThing(copy, thing, count)
    unarmed = gearOf(copy).weapon === null
  })
  if (!done) return
  // The weapon they had sheathed or dropped is gone: their hands are just empty.
  const state = useWeaponState(play.id)
  if (unarmed && state.value !== 'hand') {
    entry.weaponBefore = state.value
    state.value = 'hand'
  }
  log(play.turn, entry)
}

const thingName = (thing: Thing) => (thing.kind === 'other' ? thing.name : nameOf(thing.kind, thing.id))
