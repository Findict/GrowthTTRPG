import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computeSheet, knownSpells, prepareSpells } from '@/logic/character/character'
import { startTurn, undoLast, usePlay } from '@/logic/character/play'
import { useLuckUsed } from '@/logic/character/playState'
import { endDay, endRest, restLeft, restOn, restTargets, rollRest } from '@/logic/character/rest'
import type { Condition } from '@/logic/character/wounds'
import type { Character } from '@/types'
import { aCharacter, nextDice, spell, trait } from '../../make'

// Dice a test didn't roll aren't the next one's.
beforeEach(() => void vi.restoreAllMocks())

/** Someone whose day ended like this, with these dice to rest with. */
function resting(condition: Partial<Condition>, dice: number[] = [3, 2], more: Partial<Character> = {}) {
  const character = aCharacter({ dice: dice.map(() => 4 as const), ...more })
  const sheet = computeSheet(character)
  const play = usePlay(character.id, sheet.health)
  Object.assign(play.condition, condition)
  endDay(character, sheet)
  nextDice(...dice.map((value): [number, 4] => [value, 4]))
  rollRest(character, play)
  return { character, sheet, play, on: (die: number, target: 'health' | 'wound' | number) => restOn(play, sheet, die, target) }
}

describe('the end of a day', () => {
  it('is only rested for once, and brings back what is once a day', () => {
    const character = aCharacter({ traits: [trait('Lucky')] })
    const sheet = computeSheet(character)
    const luck = useLuckUsed(character.id)
    luck.value = true
    expect(endDay(character, sheet, 'monday')).toBe(true)
    expect(luck.value).toBe(false)
    luck.value = true
    expect(endDay(character, sheet, 'monday')).toBe(false)
    expect(luck.value).toBe(true)
    expect(endDay(character, sheet, 'tuesday')).toBe(true)
    expect(luck.value).toBe(false)
  })

  it('does nothing for the dead', () => {
    const { play } = resting({ dead: true, health: 0 })
    expect(play.turn).toMatchObject({ resting: false, rolled: [] })
  })
})

describe('resting', () => {
  it('rolls once, without the dice traits give for fights', () => {
    const { character, play } = resting({ health: 2 }, [3, 2], { traits: [trait('Restless')] })
    expect(play.turn.rolled.map(({ value }) => value)).toEqual([3, 2])
    rollRest(character, play)
    expect(play.turn.rolled.map(({ value }) => value)).toEqual([3, 2])
  })

  it('heals twice what a die shows, up to full health', () => {
    const { sheet, play, on } = resting({ health: 3 }, [3, 4, 1])
    on(0, 'health')
    expect(play.condition.health).toBe(9)
    on(0, 'health')
    expect(play.condition.health).toBe(9)
    on(1, 'health')
    expect(play.condition.health).toBe(sheet.health)
    expect([restTargets(play, sheet), restLeft(play, sheet)]).toEqual([[], 0])
    undoLast(play)
    expect(play.condition.health).toBe(9)
    expect(restLeft(play, sheet)).toBe(2)
  })

  it('takes what a die shows off a severe wound, for good at 0', () => {
    const { play, on } = resting({ severe: [{ id: 1, severity: 4 }, { id: 2, severity: 2 }] }, [3, 2])
    on(0, 1)
    expect(play.condition.severe).toEqual([{ id: 1, severity: 1 }, { id: 2, severity: 2 }])
    on(1, 2)
    expect(play.condition.severe).toEqual([{ id: 1, severity: 1 }])
    undoLast(play)
    expect(play.condition.severe).toHaveLength(2)
  })

  it('gets someone who was out back up first, and then heals their health', () => {
    const { sheet, play, on } = resting({ health: 0, down: true, out: true, wound: 3 }, [3, 2])
    expect(restTargets(play, sheet)).toEqual(['wound'])
    on(0, 'health')
    expect(play.condition.down).toBe(true)
    on(0, 'wound')
    expect(play.condition).toMatchObject({ down: false, out: false, wound: 0, health: sheet.stats.Constitution })
    on(1, 'health')
    expect(play.condition.health).toBe(sheet.stats.Constitution + 4)
  })

  it('is over when they say so, or when a turn starts', () => {
    const { character, sheet, play } = resting({ health: 2 })
    endRest(play)
    expect(play.turn).toMatchObject({ resting: false, rolled: [], log: [] })
    endDay(character, sheet)
    startTurn(character, sheet)
    expect(play.turn.resting).toBe(false)
  })
})

it('changing prepared spells keeps the others known', () => {
  const [spark, light] = [spell('Spark'), spell('Light')]
  const character = aCharacter({ spells: [spark], known: [light] })
  prepareSpells(character, [light])
  expect(character.spells).toEqual([light])
  expect(knownSpells(character).sort()).toEqual([spark, light].sort())
})
