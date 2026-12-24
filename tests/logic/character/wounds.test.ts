import { describe, expect, it, vi } from 'vitest'
import {
  bleedingOut,
  closeByThemselves,
  endCombat,
  freshCondition,
  healWound,
  inDanger,
  rollCheck,
  stateOf,
  takeHit,
} from '@/logic/character/wounds'

// The examples are the ones in Rules/Combat/Health and Wounds. When a rule changes there, change it here too.

/** Down with a wound of 13, as in the rules' example. */
function goblinsVictim() {
  const condition = freshCondition(2)
  takeHit(condition, 5, 7)
  return condition
}

/** The next d20 shows this. */
const d20Shows = (roll: number) => vi.spyOn(Math, 'random').mockReturnValueOnce((roll - 0.5) / 20)

describe('a hit', () => {
  it('takes health first', () => {
    const condition = freshCondition(12)
    takeHit(condition, 3, 5)
    expect(condition).toMatchObject({ health: 9, wound: 0, severe: [] })
    expect(stateOf(condition)).toBe('up')
  })

  it('takes you down at exactly 0 health', () => {
    const condition = freshCondition(3)
    takeHit(condition, 3, 2)
    expect(stateOf(condition)).toBe('down')
    // 3 + no overkill + their roll.
    expect(condition).toMatchObject({ health: 0, wound: 5, severe: [] })
  })

  it('that takes you down leaves a wound and a severe wound', () => {
    const condition = goblinsVictim()
    expect(stateOf(condition)).toBe('down')
    expect(condition).toMatchObject({ health: 0, wound: 13 })
    expect(condition.severe.map((wound) => wound.severity)).toEqual([2])
  })

  it('while down adds its damage to the wound, and can leave another severe wound', () => {
    const condition = goblinsVictim()
    takeHit(condition, 3, 6)
    expect(condition.wound).toBe(16)
    expect(condition.severe.map((wound) => wound.severity)).toEqual([2, 2])
    takeHit(condition, 1, 2)
    expect(condition.wound).toBe(17)
    expect(condition.severe).toHaveLength(2)
  })
})

describe('incapacitated', () => {
  it('starts over 20, not at 20', () => {
    const condition = goblinsVictim()
    takeHit(condition, 7, 1)
    expect(condition.wound).toBe(20)
    expect(stateOf(condition)).toBe('down')
    takeHit(condition, 1, 1)
    expect(stateOf(condition)).toBe('incapacitated')
  })

  it('is in danger of a killing blow from 20, and of bleeding out over 20', () => {
    const condition = goblinsVictim()
    takeHit(condition, 8, 1)
    expect([inDanger(condition), bleedingOut(condition)]).toEqual([true, true])
    healWound(condition, 1, 5)
    expect([condition.wound, inDanger(condition), bleedingOut(condition)]).toEqual([20, true, false])
    healWound(condition, 1, 5)
    expect(inDanger(condition)).toBe(false)
  })

  it('lasts for the rest of the combat, even healed to 0', () => {
    const condition = goblinsVictim()
    takeHit(condition, 8, 1)
    expect(healWound(condition, 21, 5).backUp).toBe(false)
    expect(stateOf(condition)).toBe('incapacitated')
    expect(endCombat(condition, 5).backUp).toBe(true)
    expect(condition.health).toBe(5)
  })
})

describe('recovering', () => {
  it('gets you back up at 0, with as much health as your Constitution', () => {
    const condition = goblinsVictim()
    expect(healWound(condition, 4, 6).backUp).toBe(false)
    expect(condition.wound).toBe(9)
    expect(healWound(condition, 10, 6).backUp).toBe(true)
    expect(condition).toMatchObject({ health: 6, wound: 0, down: false })
    // Severe wounds stay until downtime.
    expect(condition.severe).toHaveLength(1)
  })

  it('takes a Medicine check: equal or under passes, and a kit makes it easier', () => {
    d20Shows(5)
    expect(rollCheck(2, 3)).toMatchObject({ roll: 5, passed: true })
    d20Shows(6)
    expect(rollCheck(2, 3).passed).toBe(false)
  })

  it("can't be done with Medicine 0, not even with a kit", () => {
    d20Shows(1)
    expect(rollCheck(0, 10).passed).toBe(false)
  })
})

describe('severe wounds while incapacitated', () => {
  const dice = (...values: number[]) => values.map((value, index) => ({ index, value }))

  it('each need their own dice', () => {
    const wounds = [{ id: 1, severity: 2 }, { id: 2, severity: 2 }]
    expect(closeByThemselves(dice(4), wounds)).toHaveLength(1)
    expect(closeByThemselves(dice(4, 2), wounds)).toHaveLength(2)
  })

  it('are closed as many as possible, rather than the worst one', () => {
    const closed = closeByThemselves(dice(3, 3), [{ id: 1, severity: 6 }, { id: 2, severity: 3 }, { id: 3, severity: 2 }])
    expect(closed.map(({ wound }) => wound.id)).toEqual([2, 3])
  })

  it("go on a wound they can't close, to take that much off its damage", () => {
    expect(closeByThemselves(dice(1, 1), [{ id: 1, severity: 3 }])).toEqual([{ wound: { id: 1, severity: 3 }, dice: [0, 1] }])
  })

  it('close one wound rather than two partly', () => {
    const [small, big] = [{ id: 1, severity: 2 }, { id: 2, severity: 5 }]
    expect(closeByThemselves(dice(2, 1), [big, small])).toEqual([
      { wound: big, dice: [1] },
      { wound: small, dice: [0] },
    ])
  })
})
