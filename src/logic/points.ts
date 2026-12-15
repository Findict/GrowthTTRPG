import { isMagicName } from '../data/magic'
import { ALL_PROFICIENCIES } from '../data/proficiencies'
import { EXTRA_PROFICIENCY_POINTS, EXTRA_STAT_POINTS, NO_WEAPON_STAT_POINTS } from '../data/rules'
import { STATS } from '../data/stats'
import { isUnarmed } from '../data/weapons'
import type { Character, StatName } from '../types'

// Extra points (Rules/Characters/Character Creation/_Character Creation#Extra points): a few to put into stats and
// a few into proficiencies, at character creation. Magic values can't take them.

export interface Points {
  stats: number
  proficiencies: number
}

export const isStatName = (name: string): name is StatName => (STATS as string[]).includes(name)

const isProficiencyName = (name: string) => ALL_PROFICIENCIES.some((p) => p.name === name)

/** Whether extra points can go into this: a stat or a proficiency, not a magic value. */
export function takesPoints(name: string): boolean {
  return !isMagicName(name) && (isStatName(name) || isProficiencyName(name))
}

/** How many points the character has to spend. No weapon (fighting with your fists) gives more stat points. */
export function pointBudget(character: Character): Points {
  return {
    stats: EXTRA_STAT_POINTS + (isUnarmed(character.weapon) ? NO_WEAPON_STAT_POINTS : 0),
    proficiencies: EXTRA_PROFICIENCY_POINTS,
  }
}

/** How many points they've put in. */
export function pointsSpent(character: Character): Points {
  const spent: Points = { stats: 0, proficiencies: 0 }
  for (const [name, amount] of Object.entries(character.extraPoints ?? {})) {
    if (amount <= 0 || !takesPoints(name)) continue
    if (isStatName(name)) spent.stats += amount
    else spent.proficiencies += amount
  }
  return spent
}
