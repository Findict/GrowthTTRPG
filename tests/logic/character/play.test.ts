import { describe, expect, it } from 'vitest'
import { aCharacter, armor, nextDice, spell, trait, weapon } from '../../make'
import type { RolledDie } from '@/types'
import { computeSheet } from '@/logic/character/character'
import {
  applyHealthChange,
  armorNow,
  beginTurn,
  clearFight,
  log,
  openWounds,
  playInfo,
  readPlayInfo,
  rerollDie,
  snap,
  startTurn,
  takeAttack,
  undoLast,
  usePlay,
} from '@/logic/character/play'
import { useLuckUsed, useWeaponState } from '@/logic/character/playState'

// A character's turn in a fight: rolling, what happens when it ends, and taking things back.

function inFight(more: Parameters<typeof aCharacter>[0] = {}) {
  const character = aCharacter(more)
  const sheet = computeSheet(character)
  return { character, sheet, play: usePlay(character.id, sheet.health) }
}

const die = (value: number, more: Partial<RolledDie> = {}): RolledDie => ({ size: 4, value, spent: false, bonus: false, ...more })

describe('a new turn', () => {
  it('rolls all energy dice, and everything can be used again', () => {
    const { character, sheet, play } = inFight()
    play.turn.uses = { 'sword/Heavy': 1 }
    nextDice([3, 4], [1, 4])
    startTurn(character, sheet)
    expect(play.turn.rolled.map(({ value, spent }) => [value, spent])).toEqual([[3, false], [1, false]])
    expect(play.turn.uses).toEqual({})
  })

  it("in the GM's fight, is rolled once", () => {
    const { character, sheet, play } = inFight()
    const fight = { id: 'fight', turn: 1 }
    nextDice([3, 4], [1, 4], [4, 4], [4, 4])
    startTurn(character, sheet, fight)
    startTurn(character, sheet, fight)
    expect(play.turn.rolled.map(({ value }) => value)).toEqual([3, 1])
    startTurn(character, sheet, { ...fight, turn: 2 })
    expect(play.turn.rolled.map(({ value }) => value)).toEqual([4, 4])
  })

  it("keeps a held spell's die: it can't be spent, and shows what it did", () => {
    const { character, sheet, play } = inFight()
    play.magic.held = [{ id: 1, spell: spell('Stone skin'), value: 4, size: 4, dieIndex: null }]
    nextDice([1, 4], [2, 4])
    startTurn(character, sheet)
    expect(play.turn.rolled.map(({ value, spent }) => [value, spent])).toEqual([[4, true], [2, false]])
  })
})

describe('severe wounds at the end of a turn', () => {
  it('deal their severity in damage when they were left open', () => {
    const { sheet, play } = inFight()
    play.condition.severe = [{ id: 1, severity: 2 }, { id: 2, severity: 3 }]
    play.turn.dueIds = [1, 2]
    play.turn.rolled = [die(3, { spent: true })]
    log(play.turn, { key: 'wound/2', name: 'Close wound 2', dice: [0], ability: true })
    beginTurn(play, sheet)
    expect(play.condition.health).toBe(sheet.health - 2)
    // The next turn, both are due.
    expect(play.turn.dueIds).toEqual([1, 2])
  })

  it('deal less when they were partly closed: 1 with a severity of 3 and a 2 spent on it', () => {
    const { sheet, play } = inFight()
    play.condition.severe = [{ id: 1, severity: 3 }]
    Object.assign(play.turn, { dueIds: [1], rolled: [die(2, { spent: true })] })
    log(play.turn, { key: 'wound/1', name: 'Close wound', dice: [0], ability: true })
    expect(openWounds(play)).toEqual([{ id: 1, severity: 3, open: 1 }])
    beginTurn(play, sheet)
    expect(play.condition.health).toBe(sheet.health - 1)
  })

  it('from this turn start the turn after', () => {
    const { sheet, play } = inFight()
    play.condition.severe = [{ id: 1, severity: 2 }]
    beginTurn(play, sheet)
    expect(play.condition.health).toBe(sheet.health)
  })

  it('are closed by the dice themselves while incapacitated', () => {
    const { character, sheet, play } = inFight()
    Object.assign(play.condition, { health: 0, down: true, out: true, wound: 25, severe: [{ id: 1, severity: 3 }] })
    nextDice([3, 4], [1, 4])
    startTurn(character, sheet)
    expect(play.turn.rolled.map(({ spent }) => spent)).toEqual([true, false])
    beginTurn(play, sheet)
    expect(play.condition.wound).toBe(25)
  })
})

describe('undo', () => {
  it('puts back health, wounds and held spells after a hit', () => {
    const { play } = inFight()
    play.magic.held = [{ id: 1, spell: spell('Stone skin'), value: 3, size: 4, dieIndex: null }]
    const before = snap({ condition: play.condition, magic: play.magic })
    takeAttack(play, 20, 6)
    expect(play.condition.down).toBe(true)
    expect(play.magic.held).toEqual([])
    undoLast(play)
    expect({ condition: play.condition, magic: play.magic }).toEqual(before)
    expect(play.turn.log).toEqual([])
  })

  it('gives back the dice and the use of an ability', () => {
    const { play } = inFight()
    play.turn.rolled = [die(3, { spent: true }), die(2, { spent: true })]
    play.turn.uses = { slash: 2 }
    log(play.turn, { key: 'slash', name: 'Slash', dice: [1], ability: true })
    undoLast(play)
    expect(play.turn.rolled.map(({ spent }) => spent)).toEqual([true, false])
    expect(play.turn.uses.slash).toBe(1)
  })

  it('by the GM only works on what is still the last thing', () => {
    const { character, sheet, play } = inFight()
    takeAttack(play, 2, 1)
    const first = play.turn.log[0].id
    takeAttack(play, 3, 1)
    applyHealthChange(character, sheet, { kind: 'undo', entry: first })
    expect(play.condition.health).toBe(sheet.health - 5)
    applyHealthChange(character, sheet, { kind: 'undo', entry: play.turn.log[1].id })
    expect(play.condition.health).toBe(sheet.health - 2)
  })
})

describe('armor', () => {
  const inChain = () => inFight({ armor: armor('Chain armor') })

  it('takes 1 off for each point, but at least 1 gets through', () => {
    const { sheet, play } = inChain()
    takeAttack(play, 5, 3, 'Slash', { armor: 2 })
    expect(play.condition.health).toBe(sheet.health - 3)
    expect(play.turn.log[0].note).toContain('armor stops 2')
    takeAttack(play, 2, 3, 'Poke', { armor: 2 })
    expect(play.condition.health).toBe(sheet.health - 4)
  })

  it("doesn't count where an attack ignores it, and less after a Dent, until the fight is over", () => {
    const { sheet, play } = inChain()
    takeAttack(play, 4, 3, 'Heavy attack', { armor: 2, ignores: 1 })
    expect(play.condition.health).toBe(sheet.health - 3)
    takeAttack(play, 3, 3, 'Dent', { armor: 2, lowers: 1 })
    expect(armorNow(sheet, play.marks)).toBe(1)
    undoLast(play)
    expect(armorNow(sheet, play.marks)).toBe(2)
    play.marks.armorLess = 9
    expect(armorNow(sheet, play.marks)).toBe(0)
    clearFight(play)
    expect(armorNow(sheet, play.marks)).toBe(2)
  })

  it('counts when the GM hits them, unless the GM says it does not', () => {
    const { character, sheet, play } = inChain()
    applyHealthChange(character, sheet, { kind: 'hit', damage: 4, roll: 1 })
    expect(play.condition.health).toBe(sheet.health - 2)
    applyHealthChange(character, sheet, { kind: 'hit', damage: 4, roll: 1, armor: false })
    expect(play.condition.health).toBe(sheet.health - 6)
  })
})

describe('traits on a turn', () => {
  it('Butterfingers drop their weapon on two 1s, but not on one', () => {
    const { character, sheet, play } = inFight({ traits: [trait('Butterfingers')], weapon: weapon('Mace') })
    const held = useWeaponState(character.id)
    nextDice([1, 4], [2, 4], [1, 4], [1, 4])
    startTurn(character, sheet)
    expect(held.value).toBe('hand')
    startTurn(character, sheet)
    expect(held.value).toBe('dropped')
    undoLast(play)
    expect(held.value).toBe('hand')
  })

  it('Lucky rolls an unspent die again, once a day', () => {
    const { character, play } = inFight({ traits: [trait('Lucky')] })
    play.turn.rolled = [die(1), die(2)]
    nextDice([4, 4])
    rerollDie(play, 0)
    rerollDie(play, 1)
    expect(play.turn.rolled.map(({ value }) => value)).toEqual([4, 2])
    undoLast(play)
    expect(play.turn.rolled[0].value).toBe(1)
    expect(useLuckUsed(character.id).value).toBe(false)
  })
})

describe('between browsers', () => {
  it('how a character is doing arrives as it was sent', () => {
    const { character, sheet, play } = inFight()
    nextDice([3, 4], [1, 4])
    startTurn(character, sheet, { id: 'fight', turn: 1 })
    takeAttack(play, 20, 6)
    const sent = playInfo(character, sheet)
    expect(readPlayInfo(snap(sent))).toMatchObject({ condition: sent.condition, dice: [{ value: 3 }, { value: 1 }], fight: sent.fight })
  })

  it('nonsense is made harmless', () => {
    expect(readPlayInfo(null)).toBeNull()
    expect(readPlayInfo({ health: 5 })).toBeNull()
    const read = readPlayInfo({ characterId: 'a', health: -5, dice: [{ size: 1000, value: 'x' }, null], condition: { wound: 1e9 } })
    expect(read).toMatchObject({ health: 0, dice: [{ size: 4, value: 0 }], condition: { wound: 999 } })
  })

  it("a change that isn't one does nothing", () => {
    const { character, sheet, play } = inFight()
    applyHealthChange(character, sheet, { kind: 'hit', damage: Number.NaN, roll: 3 })
    applyHealthChange(character, sheet, null as never)
    expect(play.condition.health).toBe(sheet.health)
  })
})
