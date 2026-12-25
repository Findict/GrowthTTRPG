import { describe, expect, it } from 'vitest'
import { findCard } from '@/data/weapons'
import { computeSheet } from '@/logic/character/character'
import { countOf } from '@/logic/character/inventory'
import { canDodgeIn } from '@/logic/character/armor'
import { afterUse, cantUse, freshMarks, leftToThrow, pickedUp, toMarks } from '@/logic/character/marks'
import { clearFight, log, undoLast, usePlay, type TurnEntry } from '@/logic/character/play'
import { useWeaponState } from '@/logic/character/playState'
import { useCharacters } from '@/logic/character/storage'
import { armorMoves, doWeaponMove, freeWeaponMove, leaveBehind, tooMuchBy, weaponMoves } from '@/logic/character/weaponMoves'
import type { Character, Thing } from '@/types'
import { aCharacter, armor, item, trait, weapon } from '../../make'

const { find, save } = useCharacters()
const card = (name: string) => ({ kind: 'weapons', id: weapon(name) }) as const

/** Someone in a fight, saved, who carries a greatsword next to what they hold. */
function fighter(more: Partial<Character> = {}) {
  const character = aCharacter({
    campaign: { id: 'c', name: 'C' }, weapon: weapon('Mace'), shield: weapon('Basic shield'),
    inventory: [{ ...card('Greatsword'), count: 1 }], ...more,
  })
  save(character)
  const play = usePlay(character.id, 10)
  const now = () => find(character.id)!
  const state = () => useWeaponState(character.id).value
  const moves = () => [...weaponMoves(now(), state(), play.marks), ...armorMoves(now(), state())]
  /** Does the one called this, for a die or for free. */
  function move(name: string) {
    const picked = moves().find((other) => other.name === name)!
    expect(picked, name).toBeDefined()
    if (picked.free) return freeWeaponMove(play, now(), picked)
    const entry: Omit<TurnEntry, 'id'> = { key: picked.key, name, dice: [], ability: true }
    doWeaponMove(play, now(), picked, entry)
    log(play.turn, entry)
  }
  return { play, now, moves, move, names: () => moves().map(({ name, free }) => (free ? `${name}, free` : name)) }
}

describe('switching weapons in a fight', () => {
  it('starts with empty hands: dropping is free, sheathing costs a die', () => {
    const { names } = fighter()
    expect(names()).toEqual(['Drop your Mace, free', 'Sheathe your Mace and shield'])
  })

  it('then another weapon can be drawn, and undo puts everything back', () => {
    const { play, now, names, move } = fighter()
    move('Drop your Mace')
    expect(names()).toEqual(['Pick up your Mace', 'Draw your Greatsword'])
    move('Draw your Greatsword')
    // It takes 2 hands: the shield goes away too.
    expect(now()).toMatchObject({ weapon: weapon('Greatsword'), shield: null })
    expect(useWeaponState(now().id).value).toBe('hand')
    undoLast(play)
    expect(now()).toMatchObject({ weapon: weapon('Mace'), shield: weapon('Basic shield') })
    expect(countOf(now(), card('Greatsword'))).toBe(1)
    undoLast(play)
    expect(useWeaponState(now().id).value).toBe('hand')
  })

  it('a dropped one stays on the ground: picking it up costs a die, also with Quick Draw', () => {
    const { now, names, move } = fighter({ traits: [trait('Quick Draw')], shield: null })
    move('Drop your Mace')
    expect(names()).toEqual(['Pick up your Mace', 'Draw your Greatsword, free'])
    move('Draw your Greatsword')
    move('Drop your Greatsword')
    expect(names()).toEqual(['Pick up your Greatsword', 'Pick up your Mace'])
    move('Pick up your Mace')
    expect(now().weapon).toBe(weapon('Mace'))
  })

  it('a sheathed one goes into the inventory, with the shield, and still weighs as much', () => {
    const { play, now, names, move } = fighter()
    const { weight } = computeSheet(now())
    move('Sheathe your Mace and shield')
    expect(now()).toMatchObject({ weapon: null, shield: null })
    expect([countOf(now(), card('Mace')), countOf(now(), card('Basic shield'))]).toEqual([1, 1])
    expect(computeSheet(now()).weight).toBe(weight)
    expect(names()).toEqual(['Draw your Greatsword', 'Draw your Mace and Basic shield'])
    move('Draw your Mace and Basic shield')
    expect(now()).toMatchObject({ weapon: weapon('Mace'), shield: weapon('Basic shield') })
    undoLast(play)
    undoLast(play)
    expect(now()).toMatchObject({ weapon: weapon('Mace'), shield: weapon('Basic shield') })
    expect(countOf(now(), card('Mace'))).toBe(0)
  })

  it('a sheathed one is not on the ground: it comes along', () => {
    const { play, now, names, move } = fighter({ shield: null })
    move('Sheathe your Mace')
    move('Draw your Greatsword')
    expect(play.marks.dropped).toEqual([])
    expect(countOf(now(), card('Mace'))).toBe(1)
    move('Drop your Greatsword')
    expect(names()).toEqual(['Pick up your Greatsword', 'Draw your Mace'])
  })
})

describe('changing armor in a fight', () => {
  const plate = { kind: 'armors', id: armor('Plate armor') } as const
  const inChain = () => fighter({ weapon: null, shield: null, armor: armor('Chain armor'), inventory: [{ ...plate, count: 1 }] })

  it('takes a die to take it off or to swap it, and weighs the same', () => {
    const { play, now, names, move } = inChain()
    const { weight } = computeSheet(now())
    expect(names()).toEqual(['Take off your Chain armor', 'Put on your Plate armor'])
    move('Put on your Plate armor')
    expect(now().armor).toBe(plate.id)
    expect(names()).toEqual(['Take off your Plate armor', 'Put on your Chain armor'])
    move('Take off your Plate armor')
    expect([now().armor, computeSheet(now()).weight]).toEqual([null, weight])
    undoLast(play)
    undoLast(play)
    expect(now().armor).toBe(armor('Chain armor'))
    expect(countOf(now(), plate)).toBe(1)
  })

  it('leaves a weapon on the ground where it is', () => {
    const { now, move } = fighter({ armor: armor('Chain armor') })
    move('Drop your Mace')
    move('Take off your Chain armor')
    expect(useWeaponState(now().id).value).toBe('dropped')
  })
})

it('only heavy armor is too heavy to dodge in', () => {
  expect((['light', 'medium', 'heavy'] as const).map((type) => canDodgeIn({ type }))).toEqual([true, true, false])
  expect(canDodgeIn(null)).toBe(true)
})

describe('a crossbow', () => {
  const crossbow = findCard(weapon('Crossbow'))!
  const [shoot, reload] = ['Shoot', 'Reload'].map((name) => crossbow.actions.find((action) => action.name === name)!)

  it('shoots once, and has to be loaded again', () => {
    const start = freshMarks()
    expect([cantUse(crossbow, shoot, start), cantUse(crossbow, reload, start)]).toEqual([null, 'Loaded already'])
    const shot = afterUse(crossbow, shoot, start)
    expect([cantUse(crossbow, shoot, shot), cantUse(crossbow, reload, shot)]).toEqual(['Not loaded', null])
    expect(afterUse(crossbow, reload, shot)).toEqual(start)
  })
})

describe('throwing knives', () => {
  const knives = findCard(weapon('Throwing knives'))!
  const action = (name: string) => knives.actions.find((other) => other.name === name)!

  it('run out, and come back one by one for a die', () => {
    let marks = afterUse(knives, action('Double throw'), freshMarks())
    marks = afterUse(knives, action('Throw'), marks)
    expect(leftToThrow(knives, marks)).toBe(1)
    expect(cantUse(knives, action('Double throw'), marks)).toBe('Needs 2: you have 1 left')
    expect(cantUse(knives, action('Throw'), marks)).toBeNull()
    expect(leftToThrow(knives, pickedUp(knives.id, marks))).toBe(2)
  })

  it('can be picked up in a fight, and are all back after it', () => {
    const { play, names, move } = fighter({ weapon: knives.id, shield: null })
    expect(names()).not.toContain('Pick up a knife')
    play.marks.thrown = { [knives.id]: 3 }
    move('Pick up a knife')
    expect(leftToThrow(knives, play.marks)).toBe(2)
    undoLast(play)
    expect(leftToThrow(knives, play.marks)).toBe(1)
    clearFight(play)
    expect(leftToThrow(knives, play.marks)).toBe(4)
  })
})

describe('carrying too much', () => {
  const rope: Thing = { kind: 'items', id: item('Rope') }

  it('is over once enough is left behind, and undo gives it back', () => {
    const { play, now } = fighter({ weapon: null, shield: null, inventory: [{ ...rope, count: 50 }] })
    const over = () => tooMuchBy(computeSheet(now()), now())
    const { maxWeight } = computeSheet(now())
    expect(over()).toBe(50 - maxWeight)
    leaveBehind(play, now(), rope, 50 - maxWeight)
    expect(over()).toBe(0)
    undoLast(play)
    expect(countOf(now(), rope)).toBe(50)
  })

  it('counts what they hold too, but not what lies on the ground', () => {
    const { play, now } = fighter({ weapon: weapon('Greatsword'), shield: null, inventory: [] })
    const sheet = { weight: 2, maxWeight: 1 }
    expect(tooMuchBy(sheet, now(), 'hand', play.marks)).toBe(1)
    expect(tooMuchBy(sheet, now(), 'dropped', play.marks)).toBe(0)
    leaveBehind(play, now(), card('Greatsword'))
    expect(now().weapon).toBeNull()
    undoLast(play)
    expect(now().weapon).toBe(weapon('Greatsword'))
  })
})

it('what a fight left is made harmless from a save', () => {
  expect(toMarks(null)).toEqual(freshMarks())
  expect(toMarks({ armorLess: -3, hurt: 'yes', unloaded: [1, 'a'], thrown: { b: 'x', c: 2 } })).toEqual({ ...freshMarks(), unloaded: ['a'], thrown: { b: 0, c: 2 } })
})
