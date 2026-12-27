import { creatureLevel, findCreature } from '@/data/creatures'
import { isId, newId } from '@/data/ids'
import { FIGHT_EXPERIENCE_PER_LEVEL } from '@/data/rules'
import { FISTS, findCard } from '@/data/weapons'
import {
  cardActions,
  closeWound,
  DODGE,
  MOVE,
  RECOVER,
  TREAT,
  waysToPay as waysWith,
  type BaseAbility,
} from '@/logic/character/abilities'
import { armorLeft, armorText, throughArmor } from '@/logic/character/armor'
import { ignoredArmor, loweredArmor, throwingSet } from '@/logic/character/cardText'
import { afterUse, cantUse, freshMarks, pickedUp, toMarks, type FightMarks } from '@/logic/character/marks'
import { unspentOf } from '@/logic/character/paying'
import { movementOf } from '@/logic/character/traitEffects'
import {
  closedText,
  closingName,
  healBy,
  openDamage,
  openPart,
  openWounds,
  outcomeText,
  rollEnergyDice,
  snap,
  stopsAttack,
  strikeText,
  type Strike,
} from '@/logic/character/play'
import {
  bleedingOut,
  closeByThemselves,
  describeCheck,
  freshCondition,
  rollCheck,
  rollSavingThrow,
  stateOf,
  takeHit,
  type Condition,
  type ConditionState,
} from '@/logic/character/wounds'
import { nameOf } from '@/logic/homebrew/homebrew'
import type { EntryId, RolledDie, Weapon, WeaponAction } from '@/types'
import { enemyNumber, enemyNumbers, toEncounterEnemy, type Encounter, type EncounterEnemy } from './encounters'
import { moveInitiative, startInitiative, toInitiative, type Initiative, type Side, type SideState } from './initiative'

// A fight going on (draft): an encounter being played, with who has the initiative, and each enemy's health, dice and
// what it did. The GM runs it from their lobby, and it's kept in the campaign, so a reload doesn't lose it. The players'
// side is on their own devices (logic/character/play): the GM sees it through the lobby (logic/lobby/hostFight).
// Health and wounds work for enemies as they do for players (logic/character/wounds): at 0 health an enemy is down.

/** Something an enemy did or that happened to it this turn. */
export interface EnemyEntry {
  id: string
  key: string
  name: string
  /** The dice it took, by index. */
  dice: number[]
  note: string
  /** Its health and wounds before, when they changed: Undo puts them back. */
  before?: Condition
  /** Another enemy whose wound it treated, and how that one was before. */
  patient?: { id: string; before: Condition }
  /** An attack to aim at a player: what it does. */
  strike?: Strike
  /** What the attack does besides damage, for the player. */
  effect?: string
  /** What a player aimed at it, that this came from: Undo puts it back. */
  shot?: Shot
  /** It stopped an attack, and its side got the initiative with it: how that was before. */
  initiativeBefore?: Initiative
  /** Whether it could attack back before, when this changed that. */
  counterBefore?: Counter | null
  /** What the fight had left on it before, when this changed that. */
  marksBefore?: FightMarks
  /** The curses it had before a spell put another on it. */
  cursesBefore?: EntryId<'traits'>[]
}

/** A chance to attack back, with one action: it was attacked, and didn't stop it. */
export interface Counter {
  /** The character that attacked it. Null: the GM put the hit in by hand. */
  characterId: string | null
}

/** Something a player aimed at an enemy. */
export interface Shot {
  id: string
  /** The character that did it. */
  characterId: string
  /** E.g. "Ada: Fireball". */
  name: string
  strike: Strike
}

export interface FightEnemy extends EncounterEnemy {
  /** Always there: its own name, or its number. */
  name: string
  /** Health and wounds: the same as a player's. */
  condition: Condition
  /** The health it started with. */
  maxHealth: number
  /** This turn's dice. None: not rolled. */
  dice: RolledDie[]
  /** Times each ability was used this turn, by key. */
  uses: Record<string, number>
  /** The severe wounds it had when this turn started: each deals damage when it ends, unless it's kept closed. */
  dueIds: number[]
  /** It can attack back while the players have the initiative. Null: it can't. */
  counter: Counter | null
  /** What the fight left on it so far: its armor damaged, a crossbow to reload. */
  marks: FightMarks
  /** Curses that players' spells put on it. */
  curses: EntryId<'traits'>[]
  /** This turn's id: its dice and its list belong to it. */
  turnId: string
  log: EnemyEntry[]
  /** What players aimed at it, that the GM still has to answer: it can defend. */
  incoming: Shot[]
  /** Not in the fight (yet), or gone from it: it doesn't roll, and players don't see it. */
  waiting: boolean
}

export interface Fight {
  id: string
  /** The encounter it was started from. */
  encounterId: string
  name: string
  /** For the GM, from the encounter: what happens, and their notes. */
  setup: string
  notes: string
  /** From 1. */
  turn: number
  initiative: Initiative
  enemies: FightEnemy[]
}

export const stateOfEnemy = (enemy: FightEnemy): ConditionState => stateOf(enemy.condition)

/** The ones in it: not the ones left out, or gone. */
export const inFight = (fight: Fight) => fight.enemies.filter((enemy) => !enemy.waiting)

/**
 * Starts an encounter: everyone at full health, on turn 1, with the enemies' dice rolled. `first`: the side with the
 * initiative. `out`: the enemies the GM leaves out for now, by id.
 */
export function startFight(encounter: Encounter, first: Side = 'players', out: readonly string[] = []): Fight {
  const counts = new Map<string, number>()
  const enemies = encounter.enemies.map((enemy): FightEnemy => {
    const nth = counts.get(enemy.creature) ?? 0
    counts.set(enemy.creature, nth + 1)
    const creature = findCreature(enemy.creature)
    const health = creature ? enemyNumbers(creature, enemy.changes).health : 0
    return {
      ...enemy,
      name: enemy.name || enemyNumber(nameOf('creatures', enemy.creature), nth),
      condition: freshCondition(health),
      maxHealth: health,
      dice: [],
      uses: {},
      dueIds: [],
      counter: null,
      marks: freshMarks(),
      curses: [],
      turnId: '',
      log: [],
      incoming: [],
      waiting: out.includes(enemy.id),
    }
  })
  const { id: encounterId, name, setup, notes } = encounter
  const fight: Fight = { id: newId(), encounterId, name, setup, notes, turn: 0, initiative: startInitiative(first), enemies }
  nextTurn(fight)
  return fight
}

/**
 * A new turn: every enemy rolls its energy dice, and can use everything again. Severe wounds that weren't kept closed
 * deal their damage first, as for the players, and one that's bleeding out makes its Constitution check. The initiative
 * stays where it is.
 */
export function nextTurn(fight: Fight) {
  fight.turn++
  // What was passed or ran out was about the turn before.
  fight.initiative = { ...startInitiative(fight.initiative.side), nth: fight.initiative.nth + 1 }
  for (const enemy of fight.enemies) {
    const open = enemy.waiting ? [] : openWounds({ condition: enemy.condition, turn: turnOf(enemy) })
    clearTurn(enemy)
    if (open.length) {
      const before = snap(enemy.condition)
      const amount = openDamage(open)
      const outcome = takeHit(enemy.condition, amount, 0, false)
      const name = open.length > 1 ? `${open.length} open wounds` : 'Open wound'
      note(enemy, name, `${amount} damage, ${outcomeText(outcome)}`, { before })
    }
    if (!enemy.waiting && bleedingOut(enemy.condition) && enemy.condition.hurting) {
      const before = snap(enemy.condition)
      const check = rollCheck(numbersOf(enemy)?.stats.Constitution ?? 0)
      enemy.condition.dead = !check.passed
      note(enemy, 'Constitution check', `${describeCheck(check, 'Constitution')}, ${check.passed ? 'it holds on' : 'it dies'}`, { before })
    }
    if (!enemy.waiting) rollFor(enemy)
  }
}

/** Its turn, as a character's is kept. */
const turnOf = ({ dice, dueIds, log }: FightEnemy) => ({ rolled: dice, dueIds, log })

function clearTurn(enemy: FightEnemy) {
  Object.assign(enemy, { dice: [], uses: {}, dueIds: [], counter: null, log: [], turnId: newId() })
}

/** Something that happened to it, in its list. */
function note(enemy: FightEnemy, name: string, text: string, more: Partial<EnemyEntry>) {
  enemy.log.push({ id: newId(), key: 'event/happened', name, dice: [], note: text, ...more })
}

/** Into the fight, with its dice rolled; or out of it: it ran, or it isn't needed. */
export function bringIn(enemy: FightEnemy, into: boolean) {
  enemy.waiting = !into
  enemy.incoming = []
  clearTurn(enemy)
  if (into) rollFor(enemy)
}

/** Its dice for this turn. Incapacitated, they keep its severe wounds closed by themselves, as a player's do. */
export function rollFor(enemy: FightEnemy) {
  const { condition } = enemy
  if (condition.dead) return
  enemy.dice = rollEnergyDice(findCreature(enemy.creature)?.dice ?? [])
  enemy.dueIds = condition.severe.map((wound) => wound.id)
  if (stateOf(condition) !== 'incapacitated') return
  for (const { wound, dice } of closeByThemselves(unspentOf(enemy.dice), condition.severe)) {
    for (const i of dice) enemy.dice[i].spent = true
    const key = `wound/${wound.id}`
    enemy.uses = { ...enemy.uses, [key]: 1 }
    const entry: EnemyEntry = { id: newId(), key, name: closingName(condition, wound), dice, note: '' }
    enemy.log.push(entry)
    entry.note = closedText(openPart(turnOf(enemy), wound), true)
  }
}

// ---------- What an enemy can do ----------

export interface EnemyAbility extends BaseAbility {
  damage: number | null
  effect: string
  /** A Medicine check on this enemy's wound: its own, or another's. */
  patient?: string
  /** The card it's on, and the action there. */
  from?: { card: Weapon; action: WeaponAction }
  /** Picking up something of this card's that was thrown. */
  pickUp?: Weapon
  /** Why it can't use it at all now, e.g. a crossbow that isn't loaded. */
  cant?: string
}

/** What anyone can do without a card. */
const MOVES: EnemyAbility = { ...MOVE, damage: null, effect: 'Moves further: what the die shows, in meters.' }
const DODGES: EnemyAbility = { ...DODGE, damage: null, effect: 'Gets out of the way of the attack.' }

const numbersOf = (enemy: FightEnemy) => {
  const creature = findCreature(enemy.creature)
  return creature ? enemyNumbers(creature, enemy.changes) : null
}
const medicineOf = (enemy: FightEnemy) => numbersOf(enemy)?.proficiencies.Medicine ?? 0
/** Back up with as much health as its Constitution (no more than its health, and at least 1). */
const backUpWith = (enemy: FightEnemy) => Math.max(1, Math.min(enemy.maxHealth, numbersOf(enemy)?.stats.Constitution ?? 0))

/**
 * Actions first, then reactions: what its cards unlock, moving and dodging. Down, only moving, recovering and keeping
 * severe wounds closed. `others`: the other enemies, whose wounds it can treat.
 */
export function enemyAbilities(enemy: FightEnemy, others: readonly FightEnemy[] = []): EnemyAbility[] {
  const creature = findCreature(enemy.creature)
  const state = stateOfEnemy(enemy)
  if (!creature || state === 'incapacitated' || state === 'dead') return []
  const canTreat = medicineOf(enemy) > 0
  const wounds = enemy.condition.severe
    .filter((wound) => enemy.dueIds.includes(wound.id))
    .map((wound): EnemyAbility => ({
      ...closeWound(enemy.condition, wound, openPart(turnOf(enemy), wound)),
      damage: null,
      effect: `Severity ${wound.severity}: it deals that much damage when the turn ends, less what's spent on it.`,
    }))
  if (state === 'down') {
    const recover: EnemyAbility = {
      ...RECOVER,
      damage: null,
      effect: 'A Medicine check: pass, and its wound goes down by what the die shows.',
      patient: enemy.id,
    }
    return [MOVES, ...(canTreat ? [recover] : []), ...wounds]
  }
  const { proficiencies } = enemyNumbers(creature, enemy.changes)
  const cards = [findCard(creature.weapon ?? FISTS), findCard(creature.shield)].filter((card) => card !== null)
  const own = cards.flatMap((card) =>
    cardActions(card, proficiencies[card.proficiency] ?? 0).map(
      ({ key, action }): EnemyAbility => {
        const { name, type, roll, perTurn, damage, effect } = action
        return {
          key,
          name,
          type,
          roll,
          perTurn,
          damage,
          effect,
          from: { card, action },
          cant: cantUse(card, action, enemy.marks) ?? undefined,
        }
      },
    ),
  )
  const thrown = cards.flatMap((card): EnemyAbility[] => {
    const set = throwingSet(card)
    if (!set || !enemy.marks.thrown[card.id]) return []
    const roll = { dice: 'single', min: 1 } as const
    const effect = `Any die, next to where it landed. ${enemy.marks.thrown[card.id]} thrown.`
    return [{ key: `${card.id}/pick-up`, name: `Pick up a ${set.one}`, type: 'action', roll, perTurn: 'unlimited', damage: null, effect, pickUp: card }]
  })
  const treat = others
    .filter((other) => canTreat && other !== enemy && !other.waiting && ['down', 'incapacitated'].includes(stateOfEnemy(other)))
    .map((other): EnemyAbility => ({
      ...TREAT,
      key: `${TREAT.key}/${other.id}`,
      name: `Treat ${other.name}`,
      damage: null,
      effect: `A Medicine check: pass, and ${other.name}'s wound goes down by what the die shows.`,
      patient: other.id,
    }))
  const all = [...own, ...thrown, MOVES, ...treat, ...wounds, DODGES]
  return [...all.filter((a) => a.type === 'action'), ...all.filter((a) => a.type === 'reaction')]
}

/** Whether it can use it now: each way to pay for it with the dice it has left, or why it can't. */
export type EnemyStatus = { options: number[][] } | { why: string }

/** Whether it can act now: its side has the initiative, or it can attack back. Reactions don't need either. */
export const canAct = (fight: Fight, enemy: FightEnemy) => fight.initiative.side === 'enemies' || enemy.counter !== null

export function abilityStatus(fight: Fight, enemy: FightEnemy, ability: EnemyAbility, theirRoll: number | null): EnemyStatus {
  if (enemy.dice.length === 0) return { why: 'Not rolled' }
  if (ability.type === 'action' && !canAct(fight, enemy)) return { why: 'The players have the initiative' }
  return waysToPay(enemy, ability, theirRoll)
}

function waysToPay(enemy: FightEnemy, ability: EnemyAbility, theirRoll: number | null): EnemyStatus {
  if (ability.cant) return { why: ability.cant }
  // Any die: dice showing the same are one way to pay, as for everything else it does.
  const roll = ability.roll ?? { dice: 'single', min: 1 }
  const ways = waysWith({ ...ability, roll }, { rolled: enemy.dice, uses: enemy.uses }, theirRoll)
  if (ways.kind === 'ready') return { options: ways.options }
  if (ways.kind === 'used') return { why: ways.text }
  if (unspentOf(enemy.dice).length === 0) return { why: 'No dice left' }
  return { why: ways.kind === 'their-roll' ? 'Needs their roll' : ways.text }
}

/** The dice it can still do something with. Down, moving doesn't count: only recovering and closing wounds do. */
export function diceLeft(enemy: FightEnemy): number {
  const left = unspentOf(enemy.dice).length
  if (stateOfEnemy(enemy) === 'up') return left
  const useful = enemyAbilities(enemy).some((ability) => ability.key !== MOVE.key && 'options' in waysToPay(enemy, ability, null))
  return useful ? left : 0
}

/** How the enemies are doing this turn, for the initiative. */
export const enemySide = (fight: Fight): SideState => ({
  dice: inFight(fight).reduce((sum, enemy) => sum + diceLeft(enemy), 0),
  passed: fight.initiative.enemiesPass,
})

/** The players' side stopped an attack, or the enemies': that side has the initiative now. Returns how it was before. */
export function winInitiative(fight: Fight, side: Side): Initiative | undefined {
  const before = fight.initiative
  setInitiative(fight, moveInitiative(before, side))
  return fight.initiative === before ? undefined : snap(before)
}

export function setInitiative(fight: Fight, to: Initiative) {
  if (to === fight.initiative) return
  fight.initiative = to
  // With the initiative there's no need to, and without it, it's about an attack from before.
  for (const enemy of fight.enemies) enemy.counter = null
}

/** What gave it was undone: back to how it was, unless it moved again since. */
export function undoInitiative(fight: Fight, before: Initiative | undefined) {
  if (before && fight.initiative.nth === before.nth + 1) fight.initiative = before
}

export const diceTotal = (enemy: FightEnemy, dice: readonly number[]) =>
  dice.reduce((sum, i) => sum + (enemy.dice[i]?.value ?? 0), 0)

/**
 * Uses an ability with these dice. An action with damage or an effect on others is an attack: it can be aimed. Without
 * the initiative, an action takes its chance to attack back.
 */
export function useEnemyAbility(fight: Fight, enemy: FightEnemy, ability: EnemyAbility, dice: number[]): EnemyEntry {
  const roll = diceTotal(enemy, dice)
  for (const i of dice) if (enemy.dice[i]) enemy.dice[i].spent = true
  enemy.uses = { ...enemy.uses, [ability.key]: (enemy.uses[ability.key] ?? 0) + 1 }
  const entry: EnemyEntry = { id: newId(), key: ability.key, name: ability.name, dice, note: `roll ${roll}` }
  if (ability.type === 'action' && enemy.counter) {
    entry.counterBefore = enemy.counter
    enemy.counter = null
  }
  if (ability.from || ability.pickUp) {
    const marks = ability.from ? afterUse(ability.from.card, ability.from.action, enemy.marks) : pickedUp(ability.pickUp!.id, enemy.marks)
    if (marks !== enemy.marks) {
      entry.marksBefore = snap(enemy.marks)
      enemy.marks = marks
    }
  }
  if (ability.key === MOVE.key) entry.note = `${movementOf({ traits: enemy.curses }, roll)} further`
  else if (ability.pickUp) entry.note = ''
  else if (ability.patient) treatEnemy(fight, enemy, ability.patient, roll, entry)
  else if (!ability.wound && (ability.type === 'action' || ability.damage !== null)) {
    entry.strike = { roll, damage: ability.damage, save: null, ignores: ignoredArmor(ability.effect), lowers: loweredArmor(ability.effect) }
    entry.note = strikeText(entry.strike)
    // The damage says as much
    if (ability.effect !== 'Hit') entry.effect = ability.effect
  }
  enemy.log.push(entry)
  if (ability.wound) entry.note = closedText(openPart(turnOf(enemy), ability.wound)) || 'closed'
  return entry
}

function treatEnemy(fight: Fight, enemy: FightEnemy, patientId: string, roll: number, entry: EnemyEntry) {
  const patient = fight.enemies.find((other) => other.id === patientId)
  const check = rollCheck(medicineOf(enemy))
  const rolled = describeCheck(check, 'Medicine')
  if (!patient || !check.passed) {
    entry.note = rolled
    return
  }
  entry.patient = { id: patient.id, before: snap(patient.condition) }
  entry.note = `${rolled}, ${healBy(patient.condition, roll, backUpWith(patient))}`
}

/**
 * Its health, by hand: a hit, with their roll for the wound it can leave, or healing. Healing doesn't go over what it
 * started with, and comes off the wound of one that's down.
 */
export function changeHealth(enemy: FightEnemy, by: number, name = by < 0 ? `Lost ${-by} health` : `Healed ${by}`, theirRoll = 0) {
  const { condition } = enemy
  const state = stateOf(condition)
  if (state === 'dead' || (state === 'up' && by > 0 && condition.health >= enemy.maxHealth)) return
  const before = snap(condition)
  let text = ''
  if (by < 0) text = outcomeText(takeHit(condition, -by, theirRoll))
  else if (state !== 'up') text = healBy(condition, by, backUpWith(enemy))
  else {
    condition.health = Math.min(enemy.maxHealth, condition.health + by)
    text = `health ${before.health} → ${condition.health}`
  }
  note(enemy, name, text, { before })
}

/** The points of armor it has now: less what the fight did to it. */
export const enemyArmor = (enemy: FightEnemy) => armorLeft(numbersOf(enemy)?.armor ?? 0, enemy.marks.armorLess)

/** A hit the GM puts in by hand, on its armor unless that doesn't count. */
export function hitByHand(enemy: FightEnemy, damage: number, theirRoll: number, armorCounts = true) {
  const through = throughArmor(damage, armorCounts ? enemyArmor(enemy) : 0)
  const stopped = armorText(damage, through)
  changeHealth(enemy, -through, `Hit for ${damage}${stopped ? `, ${stopped}` : ''}`, theirRoll)
}

/** A killing blow nobody stopped. */
export function killEnemy(enemy: FightEnemy) {
  const before = snap(enemy.condition)
  enemy.condition.dead = true
  enemy.dice = []
  note(enemy, 'Killing blow', 'dead', { before })
}

/**
 * A player's attack or spell on it. A spell with a saving throw: it rolls that first, and passing takes no damage, or
 * half of it. Armor takes some of the damage off, and can count less after it. A spell's curse is on it unless it resists. Still standing, it can attack back
 * when the players have the initiative. `name`: e.g. "Ada: Fireball".
 */
export function takeStrike(fight: Fight, enemy: FightEnemy, name: string, strike: Strike, shot?: Shot): string {
  const { condition } = enemy
  const notes: string[] = []
  /** For the player: not its stats or its health. */
  const came: string[] = []
  let damage = strike.damage ?? 0
  let resisted = false
  const was = stateOf(condition)
  if (strike.save && was === 'incapacitated') {
    notes.push("can't resist it")
    came.push('not resisted')
  } else if (strike.save) {
    const check = rollSavingThrow(numbersOf(enemy)?.stats[strike.save.stat] ?? 0, strike.save.modifier)
    notes.push(describeCheck(check, strike.save.stat))
    came.push(check.passed ? 'resisted' : 'not resisted')
    resisted = check.passed
    if (check.passed) damage = strike.save.half ? Math.floor(damage / 2) : 0
  }
  const before = snap(condition)
  const marksBefore = snap(enemy.marks)
  const through = throughArmor(damage, enemyArmor(enemy), strike)
  const stopped = armorText(damage, through)
  damage = through
  if (damage > 0 && was !== 'dead')
    notes.push(`${damage} damage${stopped ? ` (${stopped})` : ''}, ${outcomeText(takeHit(condition, damage, strike.roll))}`)
  else if (strike.damage !== null) notes.push('no damage')
  if (strike.damage !== null) came.push(damage ? `${damage} damage${stopped ? ` (${stopped})` : ''}` : 'no damage')
  if (strike.lowers && damage > 0) {
    enemy.marks = { ...enemy.marks, armorLess: enemy.marks.armorLess + strike.lowers }
    notes.push(`its armor counts ${strike.lowers} less`)
  }
  const cursesBefore = [...enemy.curses]
  if (strike.curse && !resisted && was !== 'dead' && !enemy.curses.includes(strike.curse)) {
    enemy.curses = [...enemy.curses, strike.curse]
    notes.push(`cursed: ${nameOf('traits', strike.curse)}`)
    came.push(`cursed: ${nameOf('traits', strike.curse)}`)
  }
  const state = stateOf(condition)
  if (state !== was) came.push(state)
  const counterBefore = enemy.counter
  if (fight.initiative.side === 'players' && state === 'up' && unspentOf(enemy.dice).length)
    enemy.counter = { characterId: shot?.characterId ?? null }
  else enemy.counter = null
  note(enemy, name, notes.join(', ') || 'lands', { key: 'event/strike', before, shot, counterBefore, marksBefore, cursesBefore })
  return came.join(', ') || 'it lands'
}

// ---------- What players aim at it ----------

/** Each way it can still stop an attack with this roll: which reaction, with which dice. A spell can't be stopped. */
export function defencesOf(enemy: FightEnemy, strike: Strike): { ability: EnemyAbility; dice: number[] }[] {
  if (strike.save) return []
  return enemyAbilities(enemy)
    .filter(stopsAttack)
    .flatMap((ability) => {
      const status = waysToPay(enemy, ability, strike.roll)
      return 'options' in status ? status.options.map((dice) => ({ ability, dice })) : []
    })
}

/** Each attack it can answer with, and the dice for it, when it can attack back. */
export function countersOf(enemy: FightEnemy): { ability: EnemyAbility; dice: number[] }[] {
  if (!enemy.counter) return []
  return enemyAbilities(enemy)
    .filter((ability) => ability.type === 'action' && ability.damage !== null)
    .flatMap((ability) => {
      const status = waysToPay(enemy, ability, null)
      return 'options' in status ? status.options.map((dice) => ({ ability, dice })) : []
    })
}

/**
 * A player aimed something at it. With nothing for the GM to decide, it happens right away: a spell is resisted with a
 * saving throw, and an attack it has no dice to stop lands. Returns what came of it, for the player; null while the GM
 * has to choose.
 */
export function receiveShot(fight: Fight, enemy: FightEnemy, shot: Shot): string | null {
  if (defencesOf(enemy, shot.strike).length) {
    enemy.incoming.push(shot)
    return null
  }
  return takeStrike(fight, enemy, shot.name, shot.strike, shot)
}

const dropShot = (enemy: FightEnemy, id: string) => (enemy.incoming = enemy.incoming.filter((shot) => shot.id !== id))

/** It doesn't stop it, or can't. */
export function takeShot(fight: Fight, enemy: FightEnemy, shot: Shot): string {
  dropShot(enemy, shot.id)
  return takeStrike(fight, enemy, shot.name, shot.strike, shot)
}

/** It stops it with a reaction: the enemies have the initiative now. */
export function stopShot(fight: Fight, enemy: FightEnemy, shot: Shot, ability: EnemyAbility, dice: number[]): string {
  dropShot(enemy, shot.id)
  const entry = useEnemyAbility(fight, enemy, ability, dice)
  entry.shot = shot
  entry.note = `against ${shot.name}, ${entry.note}`
  entry.initiativeBefore = winInitiative(fight, 'enemies')
  return `stopped (${ability.name})`
}

/** The player took it back. Already answered: undone too, if nothing happened to it since. */
export function withdrawShot(fight: Fight, id: string) {
  for (const enemy of fight.enemies) {
    dropShot(enemy, id)
    if (enemy.log.at(-1)?.shot?.id !== id) continue
    undoEnemy(fight, enemy)
    dropShot(enemy, id)
  }
}

/** Takes back the last thing it did, or that happened to it. What a player aimed at it is waiting again. Returns it. */
export function undoEnemy(fight: Fight, enemy: FightEnemy): EnemyEntry | undefined {
  const last = enemy.log.pop()
  if (!last) return undefined
  for (const i of last.dice) if (enemy.dice[i]) enemy.dice[i].spent = false
  if (enemy.uses[last.key]) enemy.uses = { ...enemy.uses, [last.key]: enemy.uses[last.key] - 1 }
  if (last.before) enemy.condition = last.before
  if (last.marksBefore) enemy.marks = last.marksBefore
  if (last.cursesBefore) enemy.curses = last.cursesBefore
  const patient = last.patient && fight.enemies.find((other) => other.id === last.patient?.id)
  if (patient && last.patient) patient.condition = last.patient.before
  undoInitiative(fight, last.initiativeBefore)
  if (last.counterBefore !== undefined) enemy.counter = last.counterBefore
  if (last.shot) enemy.incoming.push(last.shot)
  return last
}

// ---------- Afterwards ----------

/**
 * The experience a fight gives each character: for every level of the enemies that were in it. The GM can give another
 * amount: this is where it starts.
 */
export const fightExperience = (fight: Fight) =>
  inFight(fight).reduce((sum, { creature }) => sum + creatureLevel(findCreature(creature) ?? { dice: [] }), 0) * FIGHT_EXPERIENCE_PER_LEVEL

/** Divides experience evenly over proficiencies. What doesn't divide goes to the first ones, 1 each. */
export function divideExperience(total: number, proficiencies: readonly string[]): Record<string, number> {
  const each = Math.floor(total / (proficiencies.length || 1))
  const over = total - each * proficiencies.length
  return Object.fromEntries(proficiencies.map((name, n) => [name, each + (n < over ? 1 : 0)]).filter(([, amount]) => Number(amount) > 0))
}

// ---------- From a save ----------

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const count = (value: unknown, otherwise = 0) => (Number.isFinite(value) ? Math.max(0, Math.round(value as number)) : otherwise)

/** A campaign's fight from a save or a file, with whatever's missing filled in. Null: none, or it can't be read. */
export function toFight(value: unknown): Fight | null {
  if (!isFields(value) || !Array.isArray(value.enemies)) return null
  const enemies = value.enemies.flatMap((raw): FightEnemy[] => {
    const enemy = toEncounterEnemy(raw)
    if (!enemy || !isFields(raw)) return []
    const maxHealth = count(raw.maxHealth)
    // Before enemies had wounds, they only had health.
    const condition: Condition = isFields(raw.condition)
      ? { ...freshCondition(maxHealth), ...raw.condition }
      : freshCondition(Math.min(maxHealth, count(raw.health, maxHealth)))
    if (condition.health === 0) condition.down = true
    return [
      {
        ...enemy,
        name: enemy.name || nameOf('creatures', enemy.creature),
        condition,
        maxHealth,
        dice: Array.isArray(raw.dice) ? (raw.dice as RolledDie[]) : [],
        uses: isFields(raw.uses) ? (raw.uses as Record<string, number>) : {},
        dueIds: Array.isArray(raw.dueIds) ? (raw.dueIds as number[]) : [],
        counter: isFields(raw.counter) ? { characterId: typeof raw.counter.characterId === 'string' ? raw.counter.characterId : null } : null,
        marks: toMarks(raw.marks),
        curses: Array.isArray(raw.curses) ? (raw.curses.filter(isId) as EntryId<'traits'>[]) : [],
        turnId: typeof raw.turnId === 'string' && raw.turnId ? raw.turnId : newId(),
        log: Array.isArray(raw.log) ? (raw.log as EnemyEntry[]) : [],
        incoming: Array.isArray(raw.incoming) ? (raw.incoming as Shot[]) : [],
        waiting: raw.waiting === true,
      },
    ]
  })
  const text = (key: string) => (typeof value[key] === 'string' ? (value[key] as string) : '')
  return {
    id: text('id') || newId(),
    encounterId: text('encounterId'),
    name: text('name'),
    setup: text('setup'),
    notes: text('notes'),
    turn: Math.max(1, count(value.turn, 1)),
    initiative: toInitiative(value.initiative),
    enemies,
  }
}
