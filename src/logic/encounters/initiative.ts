// Initiative (Rules/Combat/_Combat#Initiative): which side makes the next move, the players or the enemies.
// It moves to a side that stops an attack with a reaction, and away from one that passes or runs out of dice. It stays
// where it is from one turn to the next.

export type Side = 'players' | 'enemies'

export const otherSide = (side: Side): Side => (side === 'players' ? 'enemies' : 'players')

export interface Initiative {
  side: Side
  /** Goes up each time it moves: someone who passed did so for that time only. */
  nth: number
  /** The side that lost it by running out of dice: with dice again (something was undone), it gets it back. */
  ranOut: Side | null
  /**
   * The side that passed it on, and how much had been done by then. If the other side passes too with nothing done in
   * between, the turn is over.
   */
  passed: { side: Side; done: number } | null
  /** The enemies pass, while they have it. (Each player passes on their own device.) */
  enemiesPass: boolean
  /**
   * The other side was surprised when the fight started: it can't react yet. That's over once the initiative moves, or
   * at the end of the first turn.
   */
  surprise: boolean
}

export const startInitiative = (side: Side): Initiative => ({ side, nth: 1, ranOut: null, passed: null, enemiesPass: false, surprise: false })

/** The other side has it now. The one it's given to can have it already: then it stays as it was. */
export function moveInitiative(from: Initiative, side: Side, why: Partial<Pick<Initiative, 'ranOut' | 'passed'>> = {}): Initiative {
  return from.side === side ? from : { ...startInitiative(side), nth: from.nth + 1, ...why }
}

/** Whether this side can't react: it was surprised, and hasn't had the initiative yet. */
export const isSurprised = (now: Pick<Initiative, 'side' | 'surprise'>, side: Side) => now.surprise && now.side !== side

/** How a side is doing this turn. */
export interface SideState {
  /** The dice it can still use, all together. Null: not everyone rolled yet (or there's nobody). */
  dice: number | null
  /** Everyone who still has dice passed. */
  passed: boolean
}

/**
 * What happens to the initiative now: it stays, it moves by itself (as returned), or the turn is over, as neither side
 * has anything left to do. `done`: how much was done this turn, by anyone.
 */
export function settle(now: Initiative, sides: Record<Side, SideState>, done: number): Initiative | 'stays' | 'over' {
  const mine = sides[now.side]
  const theirs = sides[otherSide(now.side)]
  if (mine.dice === null || theirs.dice === null) return 'stays'
  // Something was undone, and the side that ran out has dice after all.
  if (now.ranOut && now.ranOut !== now.side && theirs.dice > 0) return moveInitiative(now, now.ranOut)
  if (mine.dice > 0 && !mine.passed) return 'stays'
  if (theirs.dice === 0) return 'over'
  if (mine.dice === 0) return moveInitiative(now, otherSide(now.side), { ranOut: now.side })
  // Both passed, one after the other.
  if (now.passed && now.passed.done === done) return 'over'
  return moveInitiative(now, otherSide(now.side), { passed: { side: now.side, done } })
}

/** From a save: older fights had none. */
export function toInitiative(value: unknown): Initiative {
  const raw = (typeof value === 'object' && value !== null ? value : {}) as Partial<Initiative>
  return { ...startInitiative(raw.side === 'enemies' ? 'enemies' : 'players'), ...raw }
}
