import { describe, expect, it } from 'vitest'
import { idFromName } from '@/data/ids'
import type { Strike } from '@/logic/character/play'
import type { RolledDie } from '@/types'
import { newEncounter, newEncounterEnemy } from '@/logic/encounters/encounters'
import {
  countersOf,
  defencesOf,
  divideExperience,
  enemyAbilities,
  enemyArmor,
  fightExperience,
  hitByHand,
  inFight,
  nextTurn,
  receiveShot,
  startFight,
  stateOfEnemy,
  stopShot,
  takeShot,
  undoEnemy,
  useEnemyAbility,
  withdrawShot,
  type Shot,
} from '@/logic/encounters/fight'
import { trait } from '../../make'

// The GM's side of a fight, with the game's goblin: 8 health and a short sword (Attack 2+ for 3 damage, Parry).

const goblin = () => newEncounterEnemy(idFromName('creatures', 'Goblin'))

/** Two goblins, with the first's dice showing these. */
function goblins(...dice: number[]) {
  const fight = startFight({ ...newEncounter('e'), enemies: [goblin(), goblin()] })
  const [enemy, other] = fight.enemies
  enemy.dice = dice.map((value): RolledDie => ({ size: 4, value, spent: false, bonus: false }))
  return { fight, enemy, other }
}

const attack = (roll: number, damage: number | null = 3, save: Strike['save'] = null): Shot => ({
  id: `shot-${roll}`,
  characterId: 'ada',
  name: 'Ada: Attack',
  strike: { roll, damage, save },
})

describe('starting a fight', () => {
  it('numbers enemies without a name, at full health, with dice rolled', () => {
    const { fight } = goblins()
    expect(fight.enemies.map(({ name }) => name)).toEqual(['Goblin 1', 'Goblin 2'])
    expect(fight.enemies[1]).toMatchObject({ maxHealth: 8, condition: { health: 8 } })
    expect(fight.enemies[1].dice).toHaveLength(2)
  })

  it('leaves out the ones the GM keeps for later', () => {
    const enemies = [goblin(), goblin()]
    const fight = startFight({ ...newEncounter('e'), enemies }, 'enemies', [enemies[0].id])
    expect(inFight(fight).map(({ id }) => id)).toEqual([enemies[1].id])
    expect(fight.enemies[0].dice).toEqual([])
    expect(fight.initiative.side).toBe('enemies')
  })
})

describe("a player's attack", () => {
  it('lands by itself when the enemy has no dice to stop it', () => {
    const { fight, enemy } = goblins(1, 1)
    expect(receiveShot(fight, enemy, attack(4))).toBe('3 damage')
    expect(enemy.condition.health).toBe(5)
  })

  it('waits for the GM when it can be stopped', () => {
    const { fight, enemy } = goblins(3, 1)
    expect(receiveShot(fight, enemy, attack(2))).toBeNull()
    expect(enemy.incoming).toHaveLength(1)
    expect(enemy.condition.health).toBe(8)
  })

  it('that is stopped wins the enemies the initiative, and undo gives it back', () => {
    const { fight, enemy } = goblins(3, 1)
    const shot = attack(2)
    receiveShot(fight, enemy, shot)
    const parry = defencesOf(enemy, shot.strike).find(({ ability }) => ability.name === 'Parry')!
    expect(stopShot(fight, enemy, shot, parry.ability, parry.dice)).toBe('stopped (Parry)')
    expect(fight.initiative.side).toBe('enemies')
    expect(enemy).toMatchObject({ incoming: [], condition: { health: 8 }, dice: [{ spent: true }, { spent: false }] })
    undoEnemy(fight, enemy)
    expect(fight.initiative.side).toBe('players')
    expect(enemy.dice.some(({ spent }) => spent)).toBe(false)
    expect(enemy.incoming).toEqual([shot])
  })

  it('that lands gives it a chance to attack back, but only while it stands', () => {
    const { fight, enemy } = goblins(3, 1)
    takeShot(fight, enemy, attack(2))
    expect(countersOf(enemy).map(({ dice }) => dice)).toEqual([[0]])
    takeShot(fight, enemy, attack(2, 5))
    expect(stateOfEnemy(enemy)).toBe('down')
    expect(enemy.counter).toBeNull()
    expect(countersOf(enemy)).toEqual([])
  })

  it('that is taken back undoes its damage', () => {
    const { fight, enemy } = goblins(1, 1)
    const shot = attack(4)
    receiveShot(fight, enemy, shot)
    withdrawShot(fight, shot.id)
    expect(enemy).toMatchObject({ condition: { health: 8 }, incoming: [], log: [] })
  })
})

describe('a spell', () => {
  // The goblin has Dexterity 5: these pass or fail whatever the d20 shows.
  const save = (modifier: number, half: boolean) => ({ stat: 'Dexterity' as const, modifier, half })

  it("can't be parried or dodged: a saving throw decides", () => {
    const { fight, enemy } = goblins(4, 4)
    expect(receiveShot(fight, enemy, attack(4, 7, save(100, false)))).toBe('not resisted, 7 damage')
    expect(enemy.condition.health).toBe(1)
  })

  it('that is resisted does nothing, or half', () => {
    const { fight, enemy, other } = goblins(4, 4)
    expect(receiveShot(fight, enemy, attack(4, 7, save(-100, false)))).toBe('resisted, no damage')
    expect(receiveShot(fight, other, attack(4, 7, save(-100, true)))).toBe('resisted, 3 damage')
  })
})

describe('an enemy that is down', () => {
  it('can only move, recover and close wounds: a goblin has no Medicine', () => {
    const { fight, enemy } = goblins(4, 4)
    takeShot(fight, enemy, attack(4, 8))
    expect(enemyAbilities(enemy).map(({ name }) => name)).toEqual(['Move'])
  })

  it('takes damage from open severe wounds when the turn ends', () => {
    const { fight, enemy } = goblins(4, 4)
    takeShot(fight, enemy, attack(8, 8))
    // 3 + their roll, and a severe wound of 8 ÷ 4.
    expect(enemy.condition).toMatchObject({ wound: 11, severe: [{ severity: 2 }] })
    nextTurn(fight)
    expect(enemy.condition.wound).toBe(11)
    // Whatever the dice did by themselves, nothing went on it:
    enemy.log = []
    nextTurn(fight)
    expect(enemy.condition.wound).toBe(13)
  })

  it('keeps a wound partly closed: that much comes off', () => {
    const { fight, enemy } = goblins(1, 4)
    enemy.condition = { ...enemy.condition, health: 0, down: true, wound: 5, severe: [{ id: 1, severity: 3 }] }
    enemy.dueIds = [1]
    const close = enemyAbilities(enemy).find(({ wound }) => wound)!
    expect(useEnemyAbility(fight, enemy, close, [0]).note).toBe('2 left open')
    nextTurn(fight)
    expect(enemy.condition.wound).toBe(7)
  })
})

describe('an enemy in armor', () => {
  it("has its creature's, changed by the GM, and it stops that much", () => {
    const { fight, enemy } = goblins(1, 1)
    enemy.changes = { Armor: 2 }
    expect(takeShot(fight, enemy, attack(4, 5))).toBe('3 damage (armor stops 2)')
    expect(enemy.condition.health).toBe(5)
  })

  it("stops a spell too, but not what an attack ignores, and less after a Dent", () => {
    const { fight, enemy } = goblins(1, 1)
    enemy.changes = { Armor: 2 }
    const hit = (strike: Partial<Strike>) => takeShot(fight, enemy, { ...attack(4, 2), id: `${Math.random()}`, strike: { roll: 4, damage: 2, save: null, ...strike } })
    expect(hit({ ignores: 1 })).toBe('1 damage (armor stops 1)')
    expect(hit({ save: { stat: 'Dexterity', modifier: 100, half: false } })).toBe('not resisted, 1 damage (armor stops 1)')
    hit({ lowers: 1 })
    expect(enemyArmor(enemy)).toBe(1)
    undoEnemy(fight, enemy)
    expect(enemyArmor(enemy)).toBe(2)
  })

  it('counts against a hit typed in, unless the GM says it does not', () => {
    const { enemy } = goblins()
    enemy.changes = { Armor: 1 }
    hitByHand(enemy, 3, 2)
    expect(enemy.condition.health).toBe(6)
    hitByHand(enemy, 3, 2, false)
    expect(enemy.condition.health).toBe(3)
  })
})

describe("a spell's curse", () => {
  const slowed = trait('Slowed')
  const curse = (modifier: number): Shot => ({
    ...attack(4, null, { stat: 'Dexterity', modifier, half: false }), strike: { roll: 4, damage: null, save: { stat: 'Dexterity', modifier, half: false }, curse: slowed },
  })

  it("is on an enemy that doesn't resist it, until it's undone", () => {
    const { fight, enemy } = goblins(3, 4)
    expect(takeShot(fight, enemy, curse(-100))).toBe('resisted')
    expect(enemy.curses).toEqual([])
    expect(takeShot(fight, enemy, curse(100))).toBe('not resisted, cursed: Slowed')
    expect(enemy.curses).toEqual([slowed])
    undoEnemy(fight, enemy)
    expect(enemy.curses).toEqual([])
  })

  it('slows it down: half of what the die shows', () => {
    const { fight, enemy } = goblins(3, 1)
    enemy.curses = [slowed]
    const move = enemyAbilities(enemy).find(({ name }) => name === 'Move')!
    expect(useEnemyAbility(fight, enemy, move, [0]).note).toBe('1 further')
  })
})

describe('experience for a fight', () => {
  it('is 5 for each level of the enemies in it: two goblins of level 2 give 20', () => {
    const { fight, other } = goblins()
    expect(fightExperience(fight)).toBe(20)
    other.waiting = true
    expect(fightExperience(fight)).toBe(10)
  })

  it('is divided over the proficiencies picked, all of it', () => {
    expect(divideExperience(20, ['Swords', 'Dodging', 'Shields'])).toEqual({ Swords: 7, Dodging: 7, Shields: 6 })
    expect(divideExperience(1, ['Swords', 'Shields'])).toEqual({ Swords: 1 })
    expect(divideExperience(20, [])).toEqual({})
  })
})
