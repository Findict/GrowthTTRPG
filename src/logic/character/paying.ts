import type { RollRequirement } from '@/types'

// Paying for an ability with this turn's dice: which dice can, for a character's Play tab and for a GM's enemies.

/** A die that isn't spent yet, by its place in this turn's roll. */
export interface LeftDie {
  index: number
  value: number
}

export const unspentOf = (rolled: readonly { value: number; spent: boolean }[]): LeftDie[] =>
  rolled.map((die, index) => ({ index, value: die.value, spent: die.spent })).filter((die) => !die.spent)

/** The number a roll has to reach, or null while it depends on their roll and that isn't known. */
export function targetOf(roll: RollRequirement, theirRoll: number | null): number | null {
  if (roll.opponentPlus === undefined) return roll.min ?? null
  return theirRoll === null ? null : theirRoll + roll.opponentPlus
}

/**
 * Every way to pay for a roll with the dice left. Each way is a list of dice, by index.
 * One die: each die that reaches it. Added together: each set of dice that reaches it with no die to spare
 * (paying 2 + 3 + 6 for a 4+ isn't offered). Exact (a dodge): each set that hits it exactly.
 * Dice showing the same numbers count as one way. Cheapest first: the smallest total, then the fewest dice.
 * `usable`: every die that could take part, including the ones left out as the same as another.
 */
export function payOptions(
  dice: readonly LeftDie[],
  roll: RollRequirement,
  target: number,
  exact = false,
): { options: number[][]; usable: number[] } {
  const pays = (total: number) => (exact ? total === target : total >= target)
  const found: { total: number; picked: LeftDie[] }[] = []
  if (roll.dice === 'single') {
    for (const die of dice) if (pays(die.value)) found.push({ total: die.value, picked: [die] })
  } else {
    for (let mask = 1; mask < 1 << dice.length; mask++) {
      const picked = dice.filter((_, i) => mask & (1 << i))
      const total = picked.reduce((sum, die) => sum + die.value, 0)
      if (!pays(total)) continue
      // A die to spare: it still pays without its lowest die.
      if (!exact && picked.length > 1 && pays(total - Math.min(...picked.map((die) => die.value)))) continue
      found.push({ total, picked })
    }
  }
  const usable = [...new Set(found.flatMap((way) => way.picked.map((die) => die.index)))]
  const seen = new Set<string>()
  const options = found
    .sort((a, b) => a.total - b.total || a.picked.length - b.picked.length)
    .filter((way) => {
      const values = way.picked.map((die) => die.value).sort((a, b) => b - a).join('+')
      if (seen.has(values)) return false
      seen.add(values)
      return true
    })
    .map((way) => way.picked.map((die) => die.index))
  return { options, usable }
}

/** Why no dice pay for it, e.g. "Needs a 3+ on one die". */
export function shortText(roll: RollRequirement, target: number, exact: boolean): string {
  if (exact) return roll.dice === 'single' ? `Needs exactly ${target} on one die` : `Can't make exactly ${target}`
  return roll.dice === 'single' ? `Needs a ${target}+ on one die` : `Needs ${target} in total`
}
