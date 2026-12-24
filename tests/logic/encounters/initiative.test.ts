import { describe, expect, it } from 'vitest'
import { moveInitiative, settle, startInitiative, type Initiative, type SideState } from '@/logic/encounters/initiative'

// Who makes the next move (Rules/Combat/_Combat#Initiative).

const has = (dice: number | null, passed = false): SideState => ({ dice, passed })
const players = startInitiative('players')

describe('the initiative', () => {
  it('stays with a side that can still act, and waits until everyone rolled', () => {
    expect(settle(players, { players: has(2), enemies: has(2) }, 0)).toBe('stays')
    expect(settle(players, { players: has(0), enemies: has(null) }, 0)).toBe('stays')
  })

  it('goes to the other side when a side is out of dice, and back when that is undone', () => {
    const moved = settle(players, { players: has(0), enemies: has(1) }, 3) as Initiative
    expect(moved.side).toBe('enemies')
    expect(settle(moved, { players: has(1), enemies: has(1) }, 2)).toMatchObject({ side: 'players' })
  })

  it('goes to the other side when a side passes, and the turn is over when both do', () => {
    const moved = settle(players, { players: has(2, true), enemies: has(2) }, 3) as Initiative
    expect(moved.side).toBe('enemies')
    expect(settle(moved, { players: has(2, true), enemies: has(2, true) }, 3)).toBe('over')
    // The enemies did something first: the players get it back.
    expect(settle(moved, { players: has(2), enemies: has(1, true) }, 4)).toMatchObject({ side: 'players' })
  })

  it('ends the turn when nobody has dice left', () => {
    expect(settle(players, { players: has(0), enemies: has(0) }, 5)).toBe('over')
  })

  it('stays as it was when a side that has it stops an attack', () => {
    expect(moveInitiative(players, 'players')).toBe(players)
  })
})
