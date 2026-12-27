import { REST_HEALTH_TIMES } from '@/data/rules'
import type { Character, CharacterSheet } from '@/types'
import { unspentOf } from './paying'
import { backUpHealth, clearFight, freshTurn, healBy, lockHeldDice, log, rollEnergyDice, snap, usePlay, type Play } from './play'
import { markDay, useLuckUsed } from './playState'
import { endCombat, stateOf } from './wounds'

// The end of a day (Rules/World Systems/The End of a Day): what's once a day is back, prepared spells can be changed, and
// everyone rolls their energy dice once, to heal with. It takes the place of a turn: the dice are in the same spot, and
// what they're used for is on the same list, so Undo and the GM's view of it work as they do in a fight.

/** What a rest's die can go on: health, the wound of someone who's down, or a severe wound by its id. */
export type RestTarget = 'health' | 'wound' | number

/**
 * A day ended: they can rest. `day`: the day's id, when it's the GM who says so. Each is only rested for once, however
 * often their app tells. False: they had it already.
 */
export function endDay(character: Character, sheet: CharacterSheet, day?: string): boolean {
  if (day !== undefined && !markDay(character.id, day)) return false
  useLuckUsed(character.id).value = false
  const play = usePlay(character.id, sheet.health)
  const { condition, magic, turn } = play
  if (stateOf(condition) === 'dead') return true
  // No fight goes on at the end of a day: nobody is out any more.
  endCombat(condition, backUpHealth(sheet))
  clearFight(play)
  Object.assign(turn, { ...freshTurn(), resting: true })
  for (const held of magic.held) held.dieIndex = null
  return true
}

/** The rest's roll, once: the dice their levels bought. Dice from traits are for fights. */
export function rollRest(character: Character, { turn, magic }: Play) {
  if (!turn.resting || turn.rolled.length) return
  turn.rolled = rollEnergyDice(character.dice)
  lockHeldDice(magic, turn.rolled)
}

/** What there is to heal now. Down, the wound comes first: health is back once that's gone. */
export function restTargets({ condition }: Play, sheet: CharacterSheet): RestTarget[] {
  if (stateOf(condition) === 'dead') return []
  const targets: RestTarget[] = []
  if (condition.down) targets.push('wound')
  else if (condition.health < sheet.health) targets.push('health')
  return [...targets, ...condition.severe.map((wound) => wound.id)]
}

/** Spends one of the rest's dice on healing. */
export function restOn(play: Play, sheet: CharacterSheet, index: number, target: RestTarget) {
  const { condition, turn } = play
  const die = turn.rolled[index]
  if (!turn.resting || !die || die.spent || !restTargets(play, sheet).includes(target)) return
  const before = snap(condition)
  let name = 'Rested'
  let note: string
  if (target === 'health') {
    condition.health = Math.min(sheet.health, condition.health + die.value * REST_HEALTH_TIMES)
    note = `health ${before.health} → ${condition.health}`
  } else if (target === 'wound') {
    note = healBy(condition, die.value, backUpHealth(sheet))
  } else {
    const wound = condition.severe.find((other) => other.id === target)!
    const left = Math.max(0, wound.severity - die.value)
    name = 'Rested, severe wound'
    note = left ? `severity ${wound.severity} → ${left}` : `severity ${wound.severity}, healed`
    condition.severe = condition.severe.flatMap((other) => (other !== wound ? [other] : left ? [{ ...other, severity: left }] : []))
  }
  die.spent = true
  log(turn, { key: 'rest', name, dice: [index], ability: false, before, note })
}

/** Dice they could still heal something with. */
export const restLeft = (play: Play, sheet: CharacterSheet) =>
  play.turn.resting && restTargets(play, sheet).length ? unspentOf(play.turn.rolled).length : 0

/** Done: the dice that are left are gone, and the spells stay as they are. */
export function endRest({ turn, magic }: Play) {
  Object.assign(turn, freshTurn())
  for (const held of magic.held) held.dieIndex = null
}
