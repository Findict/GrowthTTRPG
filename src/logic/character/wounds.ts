import { INCAPACITATED_OVER, KILLING_BLOW_FROM, SEVERITY_DIVISOR, WOUND_BASE } from '@/data/rules'
import { rollD20 } from './dice'

// Health and wounds, from Rules/Combat/Health and Wounds.

/**
 * Left by a hit that takes you down, or hits you while you're down. At the end of each turn it deals its severity in
 * damage, less what the dice spent on keeping it closed add up to. It stays until it's treated in downtime.
 */
export interface SevereWound {
  id: number
  severity: number
}

/** How a character is doing: health and wounds. */
export interface Condition {
  health: number
  /** Only while down: 3 + overkill + their roll, plus the damage of every hit after that. */
  wound: number
  /** Taken to 0 health. Back up once the wound is healed to 0, unless you're out. */
  down: boolean
  /** Incapacitated: the wound went over 20. Out for the rest of the combat, even once it's back to 20 or less. */
  out: boolean
  dead: boolean
  severe: SevereWound[]
  /** Bleeding, poisoned or the like. How these work isn't decided yet. */
  hurting: boolean
  /** Someone actively tends to you: the Constitution check is this much easier. How much isn't decided yet: the GM says. */
  tended: number
}

export type ConditionState = 'up' | 'down' | 'incapacitated' | 'dead'

export function freshCondition(health: number): Condition {
  return { health, wound: 0, down: false, out: false, dead: false, severe: [], hurting: false, tended: 0 }
}

export function stateOf(condition: Condition): ConditionState {
  if (condition.dead) return 'dead'
  if (condition.out) return 'incapacitated'
  return condition.down ? 'down' : 'up'
}

/** Incapacitated with a wound of 20 or more: an enemy can go for a killing blow. Below 20, you're out of danger. */
export function inDanger(condition: Condition): boolean {
  return !condition.dead && condition.out && condition.wound >= KILLING_BLOW_FROM
}

/** Incapacitated with a wound over 20: actively hurting means a Constitution check every turn, or you die. */
export function bleedingOut(condition: Condition): boolean {
  return !condition.dead && condition.out && condition.wound > INCAPACITATED_OVER
}

/**
 * Incapacitated: at the start of the turn your dice keep severe wounds closed by themselves, as many as they can. Dice
 * that can't close another one keep it partly closed. Which dice go to which wound: the most wounds closed, then the most
 * severity closed, then the least damage left, then the fewest dice, then the lowest total. Every way is tried, unless
 * there are too many: then the worst wounds first, each with the cheapest dice.
 */
export function closeByThemselves(
  dice: { index: number; value: number }[],
  wounds: SevereWound[],
): { wound: SevereWound; dice: number[] }[] {
  if ((wounds.length + 1) ** dice.length > 200_000) return closeGreedily(dice, wounds)
  /** For each die: the wound it goes to, by position, or -1 for none. */
  const pick: number[] = dice.map(() => -1)
  // (Set inside visit: typed so the compiler doesn't take it to stay null.)
  let best = null as { score: number[]; pick: number[] } | null
  const better = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]
    return false
  }
  const visit = (i: number) => {
    if (i < dice.length) {
      for (let w = -1; w < wounds.length; w++) {
        pick[i] = w
        visit(i + 1)
      }
      return
    }
    const sums = wounds.map(() => 0)
    pick.forEach((w, d) => {
      if (w >= 0) sums[w] += dice[d].value
    })
    const closed = wounds.filter((wound, w) => sums[w] >= wound.severity)
    const open = wounds.reduce((sum, wound, w) => sum + Math.max(0, wound.severity - sums[w]), 0)
    const used = pick.filter((w) => w >= 0).length
    const total = sums.reduce((a, b) => a + b, 0)
    // Higher is better: so damage left, dice and a high total count negative.
    const score = [closed.length, closed.reduce((sum, w) => sum + w.severity, 0), -open, -used, -total]
    if (!best || better(score, best.score)) best = { score, pick: [...pick] }
  }
  visit(0)
  const chosen = best?.pick ?? pick.map(() => -1)
  return wounds
    .map((wound, w) => ({ wound, dice: dice.filter((_, d) => chosen[d] === w).map((die) => die.index) }))
    .filter((closing) => closing.dice.length > 0)
}

function closeGreedily(dice: { index: number; value: number }[], wounds: SevereWound[]) {
  const left = [...dice].sort((a, b) => a.value - b.value)
  const result: { wound: SevereWound; dice: number[] }[] = []
  /** Too much for the dice there were. */
  const open: SevereWound[] = []
  for (const wound of [...wounds].sort((a, b) => b.severity - a.severity)) {
    const single = left.find((die) => die.value >= wound.severity)
    const taken = single ? [single] : []
    if (!single) {
      // Largest first, until it's enough.
      let sum = 0
      for (const die of [...left].reverse()) {
        if (sum >= wound.severity) break
        taken.push(die)
        sum += die.value
      }
      if (sum < wound.severity) {
        open.push(wound)
        continue
      }
    }
    for (const die of taken) left.splice(left.indexOf(die), 1)
    result.push({ wound, dice: taken.map((die) => die.index) })
  }
  // What's left goes on the worst one still open: it's more than all of it.
  if (open.length && left.length) result.push({ wound: open[0], dice: left.map((die) => die.index) })
  return result
}

/** Overkill + their roll, divided by 4, rounded down. 0: no severe wound. */
export const severityOf = (overkill: number, theirRoll: number) => Math.floor((overkill + theirRoll) / SEVERITY_DIVISOR)

/**
 * What damage does: takes health, takes you down, or (while down) adds to the wound.
 * `severity`: the severe wound it leaves, 0 for none. `incapacitated`: it puts you out of the fight.
 */
export type HitOutcome =
  | { kind: 'health'; from: number; to: number }
  | { kind: 'down'; overkill: number; theirRoll: number; wound: number; severity: number; incapacitated: boolean }
  | { kind: 'wound'; from: number; to: number; theirRoll: number; severity: number; incapacitated: boolean }

/**
 * What damage would do, without changing anything, so it can be shown before it's taken.
 * A hit can leave a severe wound. Other damage, like an open severe wound's, doesn't (`leavesWound` false).
 */
export function hitOutcome(condition: Condition, damage: number, theirRoll: number, leavesWound = true): HitOutcome {
  const severity = (overkill: number) => (leavesWound ? severityOf(overkill, theirRoll) : 0)
  if (condition.down) {
    // Your health is already 0: all of it is overkill.
    const to = condition.wound + damage
    return {
      kind: 'wound',
      from: condition.wound,
      to,
      theirRoll,
      severity: severity(damage),
      incapacitated: !condition.out && to > INCAPACITATED_OVER,
    }
  }
  if (damage < condition.health) return { kind: 'health', from: condition.health, to: condition.health - damage }
  const overkill = damage - condition.health
  const wound = WOUND_BASE + overkill + theirRoll
  return {
    kind: 'down',
    overkill,
    theirRoll,
    wound,
    severity: severity(overkill),
    incapacitated: wound > INCAPACITATED_OVER,
  }
}

export function takeHit(condition: Condition, damage: number, theirRoll: number, leavesWound = true): HitOutcome {
  const outcome = hitOutcome(condition, damage, theirRoll, leavesWound)
  if (outcome.kind === 'health') {
    condition.health = outcome.to
    return outcome
  }
  if (outcome.kind === 'wound') condition.wound = outcome.to
  else {
    condition.health = 0
    condition.down = true
    condition.wound = outcome.wound
  }
  if (outcome.incapacitated) condition.out = true
  if (outcome.severity > 0) {
    const id = Math.max(0, ...condition.severe.map((wound) => wound.id)) + 1
    condition.severe.push({ id, severity: outcome.severity })
  }
  return outcome
}

/**
 * Takes `amount` off the wound. Healed to 0, you're back up with `backUpWith` health (your Constitution), unless you're
 * out for the rest of the combat. Severe wounds stay.
 */
export function healWound(condition: Condition, amount: number, backUpWith: number): { backUp: boolean } {
  condition.wound = Math.max(0, condition.wound - amount)
  return { backUp: getUp(condition, backUpWith) }
}

/** The combat is over: no longer out. Back up if the wound is healed already. */
export function endCombat(condition: Condition, backUpWith: number): { backUp: boolean } {
  condition.out = false
  return { backUp: getUp(condition, backUpWith) }
}

function getUp(condition: Condition, backUpWith: number): boolean {
  if (!condition.down || condition.out || condition.dead || condition.wound > 0) return false
  condition.down = false
  condition.health = backUpWith
  return true
}

/** A check: roll a d20, equal to or under the number passes. `easier` comes off the roll (below 0: goes on it). */
export interface CheckResult {
  roll: number
  easier: number
  against: number
  passed: boolean
}

/** With 0 in it, you can't pass. */
export function rollCheck(against: number, easier = 0): CheckResult {
  const roll = rollD20()
  return { roll, easier, against, passed: against > 0 && roll - easier <= against }
}

/**
 * A saving throw against a spell: a check on a stat, with the spell's difficulty and roll (`modifier`) on the d20. Even
 * with a stat of 0 you can pass: anyone can throw themselves out of the way.
 */
export function rollSavingThrow(stat: number, modifier: number): CheckResult {
  const roll = rollD20()
  return { roll, easier: -modifier, against: stat, passed: roll + modifier <= stat }
}

/** E.g. "d20 5 − 3 = 2 vs Medicine 2: passed". */
export function describeCheck(check: CheckResult, name: string): string {
  const eased = check.roll - check.easier
  const by = `${check.easier < 0 ? '+' : '−'} ${Math.abs(check.easier)}`
  const rolled = check.easier ? `d20 ${check.roll} ${by} = ${eased < 0 ? `−${-eased}` : eased}` : `d20 ${check.roll}`
  return `${rolled} vs ${name} ${check.against}: ${check.passed ? 'passed' : 'failed'}`
}
