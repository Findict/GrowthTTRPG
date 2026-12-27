import { beforeEach, expect, it } from 'vitest'
import { computeSheet } from '@/logic/character/character'
import { adjustHealth, endTurns, playInfo, readPlayInfo, rerollDie, startTurn, undoLast, usePlay } from '@/logic/character/play'
import { idFromName } from '@/data/ids'
import { newEncounter, newEncounterEnemy } from '@/logic/encounters/encounters'
import { nextTurn, startFight } from '@/logic/encounters/fight'
import { enemyRolls, follow, playerRolls, type RollLine } from '@/logic/lobby/rolls'
import type { Character } from '@/types'
import { aCharacter, nextDice, trait } from '../../make'

// The GM's log of rolls, as it follows a player's turn from what their app tells, and an enemy's.

let ada: Character
let lines: RollLine[]
beforeEach(() => {
  ada = aCharacter({ traits: [trait('Lucky')] })
  lines = []
})

const sheet = () => computeSheet(ada)
const play = () => usePlay(ada.id, sheet().health)
/** What the player's app sends now, over the wire. */
const tell = () => follow(lines, playerRolls(readPlayInfo(JSON.parse(JSON.stringify(playInfo(ada, sheet()))))!, 'Ada'))
const shown = () => lines.map(({ name, note, undone }) => `${name}: ${note}${undone ? ' (undone)' : ''}`)

it('has their energy dice once, however often their app tells how they are doing', () => {
  nextDice([3, 4], [1, 4])
  startTurn(ada, sheet())
  tell()
  tell()
  expect(shown()).toEqual(['Energy dice: 3 (d4), 1 (d4)'])
})

it('crosses out what they take back, and keeps the turn before as it was', () => {
  nextDice([3, 4], [1, 4], [4, 4], [2, 4], [2, 4])
  startTurn(ada, sheet())
  rerollDie(play(), 1)
  tell()
  startTurn(ada, sheet())
  adjustHealth(play(), sheet().health, -1)
  tell()
  adjustHealth(play(), sheet().health, -1)
  tell()
  undoLast(play())
  tell()
  expect(shown()).toEqual([
    'Energy dice: 3 (d4), 4 (d4)',
    'Lucky: d4 1 → 4',
    'Energy dice: 2 (d4), 2 (d4)',
    'Lost 2 health:  (undone)',
  ])
})

it('goes on with the same list when the fight ends', () => {
  startTurn(ada, sheet())
  adjustHealth(play(), sheet().health, -1)
  tell()
  endTurns(play())
  tell()
  expect(lines).toHaveLength(2)
  expect(lines.some(({ undone }) => undone)).toBe(false)
})

it('has what enemies roll, each turn', () => {
  const fight = startFight({ ...newEncounter('e'), enemies: [newEncounterEnemy(idFromName('creatures', 'Goblin'))] })
  const [goblin] = fight.enemies
  goblin.log.push({ id: 'x', key: 'k', name: 'Attack', dice: [0], note: 'roll 3, 3 damage' })
  const attacks = { x: { who: 'Ada', answer: null } } as never
  follow(lines, enemyRolls(fight, goblin, attacks))
  expect(lines.map(({ who, turn, side }) => [who, turn, side])).toEqual([['Goblin 1', 1, 'enemies'], ['Goblin 1', 1, 'enemies']])
  expect(lines[1].note).toBe('roll 3, 3 damage → Ada: …')
  nextTurn(fight)
  follow(lines, enemyRolls(fight, goblin))
  expect(lines.map(({ name, turn }) => [name, turn])).toEqual([['Energy dice', 1], ['Attack', 1], ['Energy dice', 2]])
  expect(lines.some(({ undone }) => undone)).toBe(false)
})
