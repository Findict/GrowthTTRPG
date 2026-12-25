import { reactive, watch } from 'vue'
import { magicOf } from '@/data/magic'
import { DIE_SIZES, SEVERITY_DIVISOR, WOUND_BASE } from '@/data/rules'
import { signed } from '@/data/spells'
import { STATS } from '@/data/stats'
import { isUnarmed } from '@/data/weapons'
import { isId, newId } from '@/data/ids'
import { nameOf } from '@/logic/homebrew/homebrew'
import { loadRecord, readFields, save } from '@/logic/shared/saved'
import type {
  ActionType,
  Carried,
  Character,
  CharacterSheet,
  DieSize,
  EntryId,
  Gear,
  ItemCount,
  MagicColor,
  RolledDie,
  RollRequirement,
  SpellSave,
} from '@/types'
import { armorLeft, armorText, throughArmor, type AgainstArmor } from './armor'
import { ALL_ARMOR } from './cardText'
import { rollDie } from './dice'
import { addThing, wearAgain } from './inventory'
import { concentrationHit, type HeldSpell, type MagicState } from './magic'
import { freshMarks, type FightMarks } from './marks'
import { unspentOf } from './paying'
import { useCondition, useLuckUsed, useMagic, useMarks, useWeaponState, type WeaponState } from './playState'
import { changeCharacter } from './storage'
import { fumbles } from './traitEffects'
import {
  bleedingOut,
  closeByThemselves,
  endCombat,
  freshCondition,
  healWound,
  describeCheck,
  inDanger,
  rollCheck,
  stateOf,
  takeHit,
  type CheckResult,
  type Condition,
  type ConditionState,
  type HitOutcome,
  type SevereWound,
} from './wounds'

// A character's turn in a fight (draft): this turn's dice, what was used, and what happened to them. Kept outside the
// Play tab, so it's still there when the player looks elsewhere, and so the GM can change their health from the lobby
// (logic/lobby/joinFight). Saved in the browser, like health, wounds and charge (playState): a phone that reloads the page
// halfway a turn goes on with the same dice.

/** What something used this turn does to whoever it's aimed at. The GM sees it, to use on an enemy. */
export interface Strike extends AgainstArmor {
  /** What its dice add up to, or the charge a spell used: "their roll" for whoever it hits. */
  roll: number
  /** Null: it deals none, e.g. a spell that only holds them. */
  damage: number | null
  /** A spell's saving throw, with everything that goes onto the d20: its difficulty and its roll. */
  save: { stat: SpellSave['stat']; modifier: number; half: boolean } | null
  /** The curse a spell puts on whoever doesn't resist it. */
  curse?: EntryId<'traits'>
}

/** Something aimed at an enemy in the GM's fight. */
export interface Aimed {
  id: string
  /** The enemy's name. */
  name: string
  /** What came of it. Null: the GM hasn't said yet. */
  result: string | null
}

/** A turn of the GM's fight. */
export interface FightTurn {
  /** The fight's id: another fight has a turn 1 too. */
  id: string
  turn: number
}

/** Something used or something that happened this turn: an ability, a hit, a heal. */
export interface TurnEntry {
  id: number
  key: string
  name: string
  /**
   * The dice it took, by index. None for what happened to you, like a hit.
   * The list doesn't show a spell's dice: a locked one's number changes.
   */
  dice: number[]
  /** An ability: Undo gives the use back too. */
  ability: boolean
  /** What came of it, in short for this turn's list, e.g. "passed, wound 13 → 9". */
  note?: string
  /** The whole result, shown under Health, e.g. the check's roll. */
  detail?: string
  /** A d20 check made for it. */
  check?: CheckResult
  /** Health and wounds before, when it changed them: Undo puts them back. */
  before?: Condition
  /** Charge and held spells before, when it changed them: Undo puts them back. */
  magicBefore?: MagicState
  /** Where your weapon was, when it moved it: Undo puts it back. */
  weaponBefore?: WeaponState
  /** What they wore and held before, when they took another weapon or left something behind: Undo puts it back. */
  gearBefore?: Gear
  /** What they left behind: Undo gives it back. */
  left?: Carried
  /** What the fight had left on them before, when it changed that: Undo puts it back. */
  marksBefore?: FightMarks
  /** A die that was rolled again: what it showed. */
  dieBefore?: { index: number; value: number }
  /** It took today's luck: Undo gives it back. */
  lucky?: boolean
  /** What it used up: a medical kit, or arrows. Undo gives it back. */
  usedUp?: ItemCount
  /** An attack or a spell: what it does to whoever it's aimed at. */
  strike?: Strike
  /** In the GM's fight: still to be aimed at an enemy (or another one). */
  aiming?: boolean
  aimed?: Aimed[]
  /** It hits more than one: it can be aimed at several enemies. */
  several?: boolean
  /** Treating someone else in the lobby: the treatment's id, and whose wound. Undo takes it back there too. */
  treatment?: string
  patient?: string
  /** Someone else treated you: the treatment's id. */
  treatedBy?: string
  /** The enemy's attack this answered, stopped or taken: Undo brings it back. */
  attack?: { id: string }
  /** Whether they could attack back before, when this changed that. */
  counterBefore?: boolean
}

export interface TurnState {
  /** Another one each turn: the GM's log goes by it. */
  id: string
  rolled: RolledDie[]
  /** "Their roll": the other side's, for reactions and hits. */
  theirRoll: number | null
  /** Times each ability was used this turn, by key. */
  uses: Record<string, number>
  log: TurnEntry[]
  /** A wound over 20 and actively hurting when the turn started: a Constitution check is due. */
  saveDue: boolean
  /** The severe wounds you had when this turn started: each deals damage when it ends, unless it's kept closed. */
  dueIds: number[]
  /** The turn of the GM's fight this is. Null: not in one. */
  fight: FightTurn | null
  /** They can attack back, with one action, without the initiative: they were attacked, and took it. */
  mayCounter: boolean
  /** They passed, while their side had the initiative: the time it did (see logic/encounters/initiative). */
  passedAt: number | null
  /** Not a turn: they rest at the end of a day, and the dice are for healing (logic/character/rest). */
  resting: boolean
}

export const freshTurn = (): TurnState => ({
  id: newId(),
  rolled: [],
  theirRoll: null,
  uses: {},
  log: [],
  saveDue: false,
  dueIds: [],
  fight: null,
  mayCounter: false,
  passedAt: null,
  resting: false,
})

const TURN_KEY = 'growth.play.turn'
const turns = reactive<Record<string, TurnState>>(loadRecord(TURN_KEY, 'Turn in a fight', readFields<TurnState>))
watch(turns, (all) => save(TURN_KEY, all), { deep: true })
/** Made whole since the app opened: see playState. */
const wholeTurns = new Set<string>()

/** This turn of the character's. The same object every time. */
export function useTurn(id: string): TurnState {
  if (!wholeTurns.has(id)) {
    wholeTurns.add(id)
    turns[id] = { ...freshTurn(), ...turns[id] }
  }
  return turns[id]
}

/** Everything about a character in a fight. */
export interface Play {
  id: string
  condition: Condition
  magic: MagicState
  turn: TurnState
  /** What the fight left on them so far. */
  marks: FightMarks
}

/** `health`: the most they can have. The first time, they start with that. */
export function usePlay(id: string, health: number): Play {
  return { id, condition: useCondition(id, health), magic: useMagic(id), turn: useTurn(id), marks: useMarks(id) }
}

/** Back up with as much health as your Constitution (no more than your health). */
export const backUpHealth = (sheet: CharacterSheet) => Math.min(sheet.stats.Constitution, sheet.health)

let lastId = Math.max(0, ...Object.values(turns).flatMap((turn) => (turn.log ?? []).map((entry) => entry.id)))
/** Adds something to this turn's list, so Undo can take it back. */
export function log(turn: TurnState, entry: Omit<TurnEntry, 'id'>) {
  turn.log = [...turn.log, { id: ++lastId, ...entry }]
}

/** Something that happened to you, rather than something you used. */
export function record(
  turn: TurnState,
  key: string,
  name: string,
  before: Condition | undefined,
  more: Pick<TurnEntry, 'note' | 'detail' | 'check' | 'magicBefore' | 'marksBefore' | 'treatedBy'> = {},
) {
  log(turn, { key, name, dice: [], ability: false, before, ...more })
}

/** A plain copy, for Undo. */
export const snap = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/**
 * Takes back the last thing this turn: an ability's dice and use, and any change to health, wounds and magic. Returns
 * it: what it did to someone else has to be taken back there (logic/lobby/joinFight).
 */
export function undoLast({ id, condition, magic, turn, marks }: Play): TurnEntry | undefined {
  const last = turn.log.at(-1)
  if (!last) return undefined
  for (const i of last.dice) {
    const die = turn.rolled[i]
    if (die) die.spent = false
  }
  if (last.ability) turn.uses = { ...turn.uses, [last.key]: Math.max(0, (turn.uses[last.key] ?? 1) - 1) }
  if (last.before) Object.assign(condition, snap(last.before))
  if (last.magicBefore) {
    Object.assign(magic, snap(last.magicBefore))
    syncLockedDice(magic, turn.rolled)
  }
  if (last.weaponBefore) useWeaponState(id).value = last.weaponBefore
  if (last.marksBefore) Object.assign(marks, snap(last.marksBefore))
  const { usedUp, left, gearBefore, dieBefore } = last
  if (left) changeCharacter(id, (character) => addThing(character, left, left.count))
  if (gearBefore) changeCharacter(id, (character) => wearAgain(character, gearBefore))
  if (dieBefore && turn.rolled[dieBefore.index]) turn.rolled[dieBefore.index].value = dieBefore.value
  if (last.lucky) useLuckUsed(id).value = false
  if (usedUp) changeCharacter(id, (character) => addThing(character, { kind: 'items', id: usedUp.id }, usedUp.count))
  if (last.counterBefore !== undefined) turn.mayCounter = last.counterBefore
  if (last.key === CHECK) turn.saveDue = true
  turn.log = turn.log.slice(0, -1)
  return last
}

// ---------- A new turn ----------

/** A turn's energy dice: the ones levels bought, and the ones traits give. */
export function rollEnergyDice(dice: readonly DieSize[], bonusDice: readonly DieSize[] = []): RolledDie[] {
  return [
    ...dice.map((size) => ({ size, value: rollDie(size), spent: false, bonus: false })),
    ...bonusDice.map((size) => ({ size, value: rollDie(size), spent: false, bonus: true })),
  ]
}

/** What keeping a severe wound closed is called: they're numbered when there's more than one. */
export function closingName(condition: Condition, wound: SevereWound): string {
  if (condition.severe.length < 2) return 'Keep your wound closed'
  return `Keep wound ${condition.severe.findIndex((other) => other.id === wound.id) + 1} closed`
}

/** What came of dice on a severe wound: "2 left open". Empty when it's closed, unless it did that by itself. */
export const closedText = (open: number, byItself = false) =>
  [byItself ? 'by itself' : '', open > 0 ? `${open} left open` : ''].filter(Boolean).join(', ')

/** A reaction that stops an attack: it has to beat (or match) their roll. Not one that covers someone else. */
export const stopsAttack = ({ type, roll, effect }: { type: ActionType; roll?: RollRequirement; effect: string }) =>
  type === 'reaction' && roll?.opponentPlus !== undefined && !/ on someone next to you/i.test(effect)

/** Whether it hits more than once: then it can be aimed again, at the same enemy or another. */
export const hitsMore = (effect: string) => /\b(every|each|two|four|twice|three times|anyone|nearby)\b/i.test(effect)

/** What keeping wounds closed goes by: a character's turn, or an enemy's (logic/encounters/fight). */
interface WoundTurn {
  dueIds: readonly number[]
  rolled: readonly RolledDie[]
  log: readonly { key: string; dice: readonly number[] }[]
}

/** How much of a severe wound is still open this turn: its severity, less the dice spent on it. */
export function openPart({ rolled, log }: Omit<WoundTurn, 'dueIds'>, wound: SevereWound): number {
  const on = log.filter((entry) => entry.key === `wound/${wound.id}`).flatMap((entry) => entry.dice)
  return Math.max(0, wound.severity - on.reduce((sum, i) => sum + (rolled[i]?.value ?? 0), 0))
}

export const isClosed = (turn: Omit<WoundTurn, 'dueIds'>, wound: SevereWound) => openPart(turn, wound) === 0

/** A severe wound that isn't closed, and how much of it is open: what it deals. */
export interface OpenWound extends SevereWound {
  open: number
}

/** The severe wounds that deal damage when this turn ends: the ones you had when it started, and didn't keep closed. */
export function openWounds({ condition, turn }: { condition: Condition; turn: WoundTurn }): OpenWound[] {
  if (stateOf(condition) === 'dead') return []
  return condition.severe
    .filter((wound) => turn.dueIds.includes(wound.id))
    .map((wound) => ({ ...wound, open: openPart(turn, wound) }))
    .filter(({ open }) => open > 0)
}

/**
 * The dice they can still do something with, for the initiative. Down, moving doesn't count: only recovering, and
 * keeping a severe wound closed, also partly.
 */
export function diceLeft({ condition, turn }: Play, medicine: number): number {
  const left = unspentOf(turn.rolled)
  const state = stateOf(condition)
  if (state === 'up') return left.length
  if (state !== 'down') return 0
  return medicine > 0 || openWounds({ condition, turn }).length > 0 ? left.length : 0
}

/** What they deal when the turn ends: as much as is open. */
export const openDamage = (wounds: OpenWound[]) => wounds.reduce((sum, wound) => sum + wound.open, 0)

export const CHECK = 'event/save'

/** Over 20 and actively hurting: a Constitution check, or you die. */
export function constitutionCheck({ condition, turn }: Play, sheet: CharacterSheet) {
  const before = snap(condition)
  const check = rollCheck(sheet.stats.Constitution, Math.max(0, condition.tended || 0))
  if (!check.passed) condition.dead = true
  turn.saveDue = false
  const came = check.passed ? 'you hold on' : 'you die'
  record(turn, CHECK, 'Constitution check', before, {
    note: `${check.passed ? 'passed' : 'failed'}, ${came}`,
    detail: `${describeCheck(check, 'Constitution')}, ${came}`,
    check,
  })
}

/**
 * This turn ends and the next one begins. What was left to do happens by itself: a Constitution check that was due, and
 * the damage of severe wounds that weren't kept closed. It can take you down, but doesn't leave another severe wound:
 * it isn't a hit. Everything used can be used again. The dice are gone: the new ones are rolled with startTurn.
 */
export function beginTurn(play: Play, sheet: CharacterSheet, fight: FightTurn | null = null) {
  const { condition, magic, turn, marks } = play
  const open = openWounds(play)
  const checkDue = turn.saveDue && bleedingOut(condition) && condition.hurting
  Object.assign(turn, freshTurn(), { fight })
  for (const held of magic.held) held.dieIndex = null
  if (checkDue) constitutionCheck(play, sheet)
  if (open.length && !condition.dead) {
    const before = snap(condition)
    const amount = openDamage(open)
    const outcome = takeHit(condition, amount, 0, false)
    const marksBefore = snap(marks)
    marks.hurt = true
    record(turn, 'event/open', open.length > 1 ? `${open.length} open wounds` : 'Open wound', before, {
      note: `${amount} damage, ${outcomeText(outcome)}`,
      marksBefore,
    })
  }
  turn.saveDue = bleedingOut(condition) && condition.hurting
  turn.dueIds = stateOf(condition) === 'dead' ? [] : condition.severe.map((wound) => wound.id)
}

/** The fight is over: no more turns, so nothing is due when this one ends. What happened in it stays on the list. */
export function endTurns({ magic, turn }: Play) {
  const kept = turn.log.map((entry) => ({ ...entry, dice: [], aiming: false, marksBefore: undefined, dieBefore: undefined }))
  Object.assign(turn, { ...freshTurn(), id: turn.id, log: kept })
  for (const held of magic.held) held.dieIndex = null
}

/**
 * What the fight left on them is over with it: armor counts in full again, the crossbow is loaded, and what was thrown or
 * dropped is picked up. What was sheathed stays in the inventory.
 */
export function clearFight({ id, marks }: Play) {
  Object.assign(marks, freshMarks())
  const weapon = useWeaponState(id)
  if (weapon.value === 'dropped') weapon.value = 'hand'
}

export const sameTurn = (a: FightTurn | null, b: FightTurn | null) => a?.id === b?.id && a?.turn === b?.turn

/** A turn's roll: all energy dice. The turn before it ends, unless the GM's fight already moved on to this one. */
export function startTurn(character: Character, sheet: CharacterSheet, fight: FightTurn | null = null) {
  const play = usePlay(character.id, sheet.health)
  const { condition, magic, turn } = play
  if (!fight || !sameTurn(turn.fight, fight)) beginTurn(play, sheet, fight)
  // In the GM's fight, once per turn.
  else if (turn.rolled.length) return
  turn.rolled = rollEnergyDice(character.dice, sheet.bonusDice)
  // Held spells keep their dice: those are out of this turn's roll.
  lockHeldDice(magic, turn.rolled)
  // Butterfingers.
  const weapon = useWeaponState(character.id)
  if (weapon.value === 'hand' && !isUnarmed(character.weapon) && stateOf(condition) === 'up' && fumbles(character, turn.rolled)) {
    log(turn, { key: 'trait/butterfingers', name: `Butterfingers: dropped your ${nameOf('weapons', character.weapon ?? '')}`, dice: [], ability: false, weaponBefore: 'hand' })
    weapon.value = 'dropped'
  }
  // Incapacitated: the dice keep severe wounds closed by themselves, the body trying to save itself.
  if (stateOf(condition) !== 'incapacitated') return
  for (const { wound, dice } of closeByThemselves(unspentOf(turn.rolled), condition.severe)) {
    const key = `wound/${wound.id}`
    for (const i of dice) turn.rolled[i].spent = true
    turn.uses = { ...turn.uses, [key]: 1 }
    log(turn, { key, name: closingName(condition, wound), dice, ability: true })
    turn.log[turn.log.length - 1].note = closedText(openPart(turn, wound), true)
  }
}

// ---------- Held spells and their locked dice ----------

/**
 * Puts each held spell's die in this turn's roll: a die of the same size (or any, if none is left) shows the locked
 * number and can't be spent. Ones already placed in this roll stay where they are.
 */
export function lockHeldDice(magic: MagicState, rolled: RolledDie[]) {
  const taken = new Set<number>()
  for (const held of magic.held) {
    const i = held.dieIndex
    if (i !== null && rolled[i]?.locked && !taken.has(i)) taken.add(i)
    else held.dieIndex = null
  }
  const free = (i: number) => !taken.has(i) && rolled[i]?.spent === false
  for (const held of magic.held) {
    if (held.dieIndex !== null) continue
    let i = rolled.findIndex((die, n) => free(n) && die.size === held.size)
    if (i < 0) i = rolled.findIndex((_, n) => free(n))
    if (i < 0) continue
    taken.add(i)
    held.dieIndex = i
  }
  syncLockedDice(magic, rolled)
}

/** Makes this turn's dice match the held spells. A die let go of stays spent this turn: it's free from the next. */
export function syncLockedDice(magic: MagicState, rolled: RolledDie[]) {
  rolled.forEach((die, i) => {
    const held = magic.held.find((h) => h.dieIndex === i)
    if (held) Object.assign(die, { value: held.value, spent: true, locked: true })
    else if (die.locked) die.locked = false
  })
}

export const heldName = (held: HeldSpell) => nameOf('spells', held.spell)

/** A hit, with their roll: it breaks each held spell it beats, and takes 1 off the others' dice. Says what came of it. */
function hitConcentration({ magic, turn }: Play, theirRoll: number): string[] {
  const notes: string[] = []
  const kept: HeldSpell[] = []
  for (const held of magic.held) {
    const result = concentrationHit(held, theirRoll)
    if (result.broken) {
      notes.push(`${heldName(held)} broken`)
      continue
    }
    held.value = result.to
    kept.push(held)
    notes.push(`${heldName(held)} ${result.from} → ${result.to}`)
  }
  magic.held = kept
  syncLockedDice(magic, turn.rolled)
  return notes
}

// ---------- Health: hits, wounds, recovering ----------

/**
 * What damage does. In full: how the wound and the severe wound add up, for the preview under Health.
 * E.g. "down, wound 13, severe wound 2", or in full "down, wound 3 + 3 overkill + 7 their roll = 13, a severe wound:
 * (3 + 7) ÷ 4 = 2".
 */
export function outcomeText(outcome: HitOutcome, full = false): string {
  if (outcome.kind === 'health') return `health ${outcome.from} → ${outcome.to}`
  // While down, all the damage is overkill.
  const overkill = outcome.kind === 'down' ? outcome.overkill : outcome.to - outcome.from
  const wound =
    outcome.kind === 'wound'
      ? `wound ${outcome.from} → ${outcome.to}`
      : full
        ? `down, wound ${WOUND_BASE} + ${overkill} overkill + ${outcome.theirRoll} their roll = ${outcome.wound}`
        : `down, wound ${outcome.wound}`
  let severe = outcome.severity > 0 ? `, severe wound ${outcome.severity}` : ''
  if (full) {
    const sum = overkill + outcome.theirRoll
    const divided = sum % SEVERITY_DIVISOR ? 'rounds down to' : '='
    severe = `, ${outcome.severity > 0 ? 'a' : 'no'} severe wound: (${overkill} + ${outcome.theirRoll}) ÷ ${SEVERITY_DIVISOR} ${divided} ${outcome.severity}`
  }
  return `${wound}${severe}${outcome.incapacitated ? ', incapacitated' : ''}`
}

/** An attack that lands, on someone with this many points of armor. */
export interface Landing extends AgainstArmor {
  armor?: number
}

/** The points of armor they have now: less what the fight did to it. */
export const armorNow = (sheet: Pick<CharacterSheet, 'armor'>, marks: FightMarks) => armorLeft(sheet.armor?.points ?? 0, marks.armorLess)

/** An attack that lands: armor takes some of it off, it can leave a severe wound, and break held spells. */
export function takeAttack(play: Play, damage: number, theirRoll: number, name = `Hit for ${damage}`, landing: Landing = {}) {
  const { condition, magic, turn, marks } = play
  if (damage <= 0 || stateOf(condition) === 'dead') return
  const before = snap(condition)
  const magicBefore = magic.held.length ? snap(magic) : undefined
  const marksBefore = snap(marks)
  const through = throughArmor(damage, armorLeft(landing.armor ?? 0, marks.armorLess), landing)
  const outcome = takeHit(condition, through, theirRoll)
  const held = hitConcentration(play, theirRoll)
  const lowers = landing.lowers ?? 0
  Object.assign(marks, { hurt: true, attacked: true, armorLess: marks.armorLess + lowers })
  const notes = [armorText(damage, through), outcomeText(outcome), ...held, lowers ? `armor counts ${lowers} less` : '']
  record(turn, 'event/hit', name, before, { note: notes.filter(Boolean).join(', '), magicBefore, marksBefore })
}

/** They're attacked, whatever comes of it. */
export function markAttacked({ marks }: Play) {
  marks.attacked = true
}

/** Lucky: an unspent die is rolled again. */
export function rerollDie({ id, turn }: Play, index: number) {
  const die = turn.rolled[index]
  const luckUsed = useLuckUsed(id)
  if (!die || die.spent || die.locked || luckUsed.value) return
  const { value } = die
  die.value = rollDie(die.size)
  luckUsed.value = true
  log(turn, {
    key: 'trait/lucky', name: 'Lucky', dice: [], ability: false, note: `d${die.size} ${value} → ${die.value}`,
    dieBefore: { index, value }, lucky: true,
  })
}

const ADJUST = 'event/adjust'

/** The − and + next to health: small corrections. Clicks in a row add up to one line this turn. */
export function adjustHealth({ condition, turn }: Play, max: number, by: 1 | -1) {
  if (stateOf(condition) !== 'up') return
  // Down to 0: like a hit with no roll
  if (by < 0 && condition.health <= 1) {
    const before = snap(condition)
    record(turn, 'event/hit', 'Lost 1 health', before, { note: outcomeText(takeHit(condition, 1, 0)) })
    return
  }
  const to = Math.min(max, condition.health + by)
  if (to === condition.health) return
  const last = turn.log.at(-1)
  const merging = last?.key === ADJUST && last.before !== undefined
  const before = merging && last.before ? last.before : snap(condition)
  condition.health = to
  const change = to - before.health
  if (merging) turn.log = turn.log.slice(0, -1)
  if (change === 0) return
  record(turn, ADJUST, change < 0 ? `Lost ${-change} health` : `Healed ${change}`, before)
  // Still the same line.
  if (merging) turn.log[turn.log.length - 1].id = last.id
}

/** Takes `amount` off the wound, and says what came of it. */
export function healBy(condition: Condition, amount: number, backUpWith: number): string {
  const from = condition.wound
  const wasInDanger = inDanger(condition)
  const { backUp } = healWound(condition, amount, backUpWith)
  if (backUp) return `back up, with ${condition.health} health`
  const healed = `wound ${from} → ${condition.wound}`
  if (!condition.out) return healed
  if (condition.wound === 0) return `${healed}: up again once the combat is over`
  return wasInDanger && !inDanger(condition) ? `${healed}, out of danger` : healed
}

/**
 * Someone else treated you: it comes off the wound. Up: it's health back, up to the most you can have.
 * `by`: who did, and the treatment's id, when it came from another player.
 */
export function takeHealing(
  { condition, turn }: Play,
  sheet: CharacterSheet,
  amount: number,
  by: { name: string; treatment: string } | null = null,
) {
  const state = stateOf(condition)
  if (amount <= 0 || state === 'dead') return
  const before = snap(condition)
  if (state !== 'up') {
    record(turn, 'event/treated', by ? `${by.name} treated you for ${amount}` : `Treated for ${amount}`, before, {
      note: healBy(condition, amount, backUpHealth(sheet)),
      treatedBy: by?.treatment,
    })
    return
  }
  // Someone else's treatment is for a wound: up again already, there's none left.
  if (by) return
  const to = Math.min(sheet.health, condition.health + amount)
  if (to === condition.health) return
  condition.health = to
  record(turn, 'event/healed-up', `Healed ${to - before.health}`, before, { note: `health ${before.health} → ${to}` })
}

export function removeSevere({ condition, turn }: Play, woundId: number) {
  const wound = condition.severe.find((w) => w.id === woundId)
  if (!wound) return
  const before = snap(condition)
  condition.severe = condition.severe.filter((w) => w.id !== woundId)
  record(turn, 'event/healed', 'Severe wound removed', before, { note: `severity ${wound.severity}` })
}

export function killingBlow({ condition, turn }: Play) {
  const before = snap(condition)
  condition.dead = true
  record(turn, 'event/killed', 'Killing blow', before, { note: 'dead' })
}

/** Incapacitated: out until the combat is over. Then back up if the wound is healed, or still down. */
export function combatOver({ condition, turn }: Play, sheet: CharacterSheet) {
  if (stateOf(condition) !== 'incapacitated') return
  const before = snap(condition)
  const { backUp } = endCombat(condition, backUpHealth(sheet))
  record(turn, 'event/over', 'Combat over', before, {
    note: backUp ? `back up, with ${condition.health} health` : `still down, wound ${condition.wound}`,
  })
}

/** Back to full health, e.g. after a fight. Severe wounds stay: they're treated in downtime. */
export function fullHealth({ condition, turn }: Play, max: number) {
  const before = snap(condition)
  Object.assign(condition, { health: max, wound: 0, down: false, out: false, dead: false, hurting: false, tended: 0 })
  record(turn, 'event/full', 'Back to full health', before)
}

// ---------- What the GM can change from the lobby ----------

export type HealthChange =
  /** `armor` false: their armor doesn't count against it. */
  | { kind: 'hit'; damage: number; roll: number; armor?: boolean }
  | { kind: 'adjust'; by: 1 | -1 }
  /**
   * Off the wound while they're down, onto their health while they're up.
   * From another player's character treating them: `by` is its name, and `treatment` an id to take it back with.
   */
  | { kind: 'heal'; amount: number; by?: string; treatment?: string }
  /** That player took it back: undone, if it's still the last thing on their list. */
  | { kind: 'unheal'; treatment: string }
  | { kind: 'full' }
  | { kind: 'kill' }
  /** The combat is over: nobody is out any more. */
  | { kind: 'over' }
  /** A severe wound taken away. */
  | { kind: 'mend'; wound: number }
  /** Takes back the last thing on their list, if that's still this one. */
  | { kind: 'undo'; entry: number }

const whole = (value: unknown, max = 999) => Math.min(max, Math.max(0, Math.round(Number(value)) || 0))

/** Does what the GM changed. It comes from another browser, so it's checked; anything else does nothing. */
export function applyHealthChange(character: Character, sheet: CharacterSheet, change: HealthChange) {
  const play = usePlay(character.id, sheet.health)
  const count = play.turn.log.length
  switch (change?.kind) {
    case 'hit':
      takeAttack(play, whole(change.damage), whole(change.roll), undefined, {
        armor: change.armor === false ? 0 : (sheet.armor?.points ?? 0),
      })
      break
    case 'adjust':
      adjustHealth(play, sheet.health, Number(change.by) < 0 ? -1 : 1)
      return
    case 'heal':
      if (typeof change.by === 'string') {
        takeHealing(play, sheet, whole(change.amount), {
          name: change.by.slice(0, 80),
          treatment: String(change.treatment ?? ''),
        })
        return
      }
      takeHealing(play, sheet, whole(change.amount))
      break
    case 'unheal':
      if (change.treatment && play.turn.log.at(-1)?.treatedBy === change.treatment) undoLast(play)
      return
    case 'full':
      fullHealth(play, sheet.health)
      break
    case 'kill':
      if (!play.condition.dead) killingBlow(play)
      break
    case 'over':
      combatOver(play, sheet)
      break
    case 'mend':
      removeSevere(play, Number(change.wound))
      break
    case 'undo':
      if (play.turn.log.at(-1)?.id === change.entry) undoLast(play)
      return
  }
  // Marked, so the player knows where it came from.
  const last = play.turn.log.at(-1)
  if (last && play.turn.log.length > count) last.name = `GM: ${last.name}`
}

// ---------- What the GM sees ----------

/** How a character is doing in a fight, as their player's app tells the GM. */
export interface PlayInfo {
  characterId: string
  condition: Condition
  /** The most health they can have. */
  health: number
  dice: RolledDie[]
  /** Another one each turn. */
  turnId: string
  /** The turn of the fight they're in. */
  fight: FightTurn | null
  charge: { color: MagicColor; have: number; max: number }[]
  held: { name: string; value: number }[]
  /** The dice they can still do something with. */
  diceLeft: number
  /** They can attack back, without the initiative. */
  mayCounter: boolean
  /** They passed, that time their side had the initiative. */
  passedAt: number | null
  /** Resting at the end of a day, and not done with it. */
  resting: boolean
  /** What severe wounds that aren't kept closed deal when this turn ends. */
  openDamage: number
  /** The points of armor they have now. */
  armor: number
  /** They took damage in this fight. */
  hurt: boolean
  /**
   * This turn's list. `strike`: something that isn't aimed at an enemy yet. `detail`: a check in full, and `passed`
   * whether it did.
   */
  used: { id: number; name: string; note: string; detail: string; passed: boolean | null; strike: Strike | null }[]
  /** The last thing on it, when it changed their health: the GM can undo it. */
  undo: { id: number; name: string } | null
}

const COLORS: MagicColor[] = ['green', 'blue', 'yellow', 'black']

export function playInfo(character: Character, sheet: CharacterSheet): PlayInfo {
  const play = usePlay(character.id, sheet.health)
  const { condition, magic, turn, marks } = play
  const last = turn.log.at(-1)
  return snap({
    characterId: character.id,
    condition,
    health: sheet.health,
    dice: turn.rolled,
    turnId: turn.id,
    fight: turn.fight,
    charge: COLORS.map((color) => ({ color, have: magic.charge[color], max: sheet.magic[magicOf(color).name] })).filter(
      ({ max }) => max > 0,
    ),
    held: magic.held.map((held) => ({ name: heldName(held), value: held.value })),
    diceLeft: diceLeft(play, sheet.proficiencies.Medicine ?? 0),
    mayCounter: turn.mayCounter,
    passedAt: turn.passedAt,
    resting: turn.resting,
    openDamage: openDamage(openWounds(play)),
    armor: armorNow(sheet, marks),
    hurt: marks.hurt,
    used: turn.log.map((entry) => ({
      id: entry.id,
      name: entry.name,
      note: [entry.note, ...(entry.aimed ?? []).map(aimedText)].filter(Boolean).join(' '),
      detail: entry.detail ?? '',
      passed: entry.check?.passed ?? null,
      strike: (!entry.aimed?.length && entry.strike) || null,
    })),
    undo: last?.before ? { id: last.id, name: last.name } : null,
  })
}

const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((item) => typeof item === 'object' && item !== null).slice(0, 60) : []

/** A strike from another browser, or null when it isn't one. */
export function readStrike(value: unknown): Strike | null {
  const strike = value as Partial<Strike> | null
  if (typeof strike !== 'object' || strike === null) return null
  const stat = STATS.find((name) => name === strike.save?.stat)
  return {
    roll: whole(strike.roll),
    damage: typeof strike.damage === 'number' ? whole(strike.damage) : null,
    save: stat
      ? { stat, modifier: Math.round(Number(strike.save?.modifier)) || 0, half: strike.save?.half === true }
      : null,
    ignores: whole(strike.ignores),
    lowers: whole(strike.lowers),
    ...(isId(strike.curse) && { curse: strike.curse as EntryId<'traits'> }),
  }
}

export function readFightTurn(value: unknown): FightTurn | null {
  const fight = value as Partial<FightTurn> | null
  if (typeof fight !== 'object' || fight === null || typeof fight.turn !== 'number') return null
  return { id: String(fight.id ?? ''), turn: whole(fight.turn, 1e6) }
}

/** What a player's app told the GM, checked: it comes from another browser. */
export function readPlayInfo(value: unknown): PlayInfo | null {
  const info = value as Partial<PlayInfo> | null
  if (typeof info !== 'object' || info === null || typeof info.characterId !== 'string') return null
  const c = (info.condition ?? {}) as Partial<Condition>
  const health = whole(info.health)
  return {
    characterId: info.characterId,
    condition: {
      ...freshCondition(whole(c.health)),
      wound: whole(c.wound),
      down: c.down === true,
      out: c.out === true,
      dead: c.dead === true,
      hurting: c.hurting === true,
      severe: list(c.severe).map((wound) => ({ id: whole(wound.id, 1e9), severity: whole(wound.severity) })),
    },
    health,
    dice: list(info.dice).map((die) => ({
      size: (DIE_SIZES.find((size) => size === die.size) ?? 4) as DieSize,
      value: whole(die.value),
      spent: die.spent === true,
      bonus: die.bonus === true,
      locked: die.locked === true,
    })),
    turnId: String(info.turnId ?? '').slice(0, 80),
    fight: readFightTurn(info.fight),
    charge: list(info.charge).flatMap(({ color, have, max }) => {
      const known = COLORS.find((other) => other === color)
      return known ? [{ color: known, have: whole(have), max: whole(max) }] : []
    }),
    held: list(info.held).map((held) => ({ name: String(held.name ?? ''), value: whole(held.value) })),
    diceLeft: whole(info.diceLeft),
    mayCounter: info.mayCounter === true,
    passedAt: typeof info.passedAt === 'number' ? whole(info.passedAt, 1e6) : null,
    resting: info.resting === true,
    openDamage: whole(info.openDamage),
    armor: whole(info.armor),
    hurt: info.hurt === true,
    used: list(info.used).map((entry) => ({
      id: whole(entry.id, 1e9),
      name: String(entry.name ?? '').slice(0, 120),
      note: String(entry.note ?? '').slice(0, 300),
      detail: String(entry.detail ?? '').slice(0, 300),
      passed: typeof entry.passed === 'boolean' ? entry.passed : null,
      strike: readStrike(entry.strike),
    })),
    undo: info.undo ? { id: whole(info.undo.id, 1e9), name: String(info.undo.name ?? '').slice(0, 120) } : null,
  }
}

/** "→ Snik: 3 damage", "→ Snik: …" */
export const aimedText = ({ name, result }: Aimed) => `→ ${name}: ${result ?? '…'}`

/** A new id for something aimed at an enemy, or a treatment: both sides know it by that. */
export const newMark = (): string => newId()

/** "roll 5, 3 damage", "roll 4, 5 damage, Dexterity save −6 for half" */
export function strikeText({ roll, damage, save, ignores = 0, curse }: Strike): string {
  const parts = [`roll ${roll}`]
  if (damage !== null) parts.push(`${damage} damage`)
  if (damage !== null && ignores) parts.push(ignores >= ALL_ARMOR ? 'ignores armor' : `ignores ${ignores} armor`)
  if (save) parts.push(`${save.stat} save ${signed(save.modifier)}${save.half ? ' for half' : ''}`)
  if (curse) parts.push(`curse: ${nameOf('traits', curse)}`)
  return parts.join(', ')
}

export const STATE_LABELS: Record<ConditionState, string> = {
  up: 'Fighting',
  down: 'Down',
  incapacitated: 'Incapacitated',
  dead: 'Dead',
}

/** The character whose Play tab is on screen: an enemy's attack shows there, and above the other screens if not. */
export const playShown = reactive<{ id: string | null }>({ id: null })
