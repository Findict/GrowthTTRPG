import { computed, ref } from 'vue'
import { spellColor } from '@/data/magic'
import { saveModifier } from '@/data/spells'
import { MOVE, RECOVER, waysToPay, type WaysToPay } from '@/logic/character/abilities'
import { takeThing, usedKits } from '@/logic/character/inventory'
import { changeCharacter } from '@/logic/character/storage'
import { describeRoll } from '@/logic/character/dice'
import { addCharge } from '@/logic/character/magic'
import { payOptions, targetOf } from '@/logic/character/paying'
import { canDodgeIn } from '@/logic/character/armor'
import { afterUse } from '@/logic/character/marks'
import { heldBack, mustFlee } from '@/logic/character/traitEffects'
import { doWeaponMove } from '@/logic/character/weaponMoves'
import {
  CHECK,
  closedText,
  constitutionCheck,
  healBy,
  hitsMore,
  isClosed,
  log,
  openPart,
  snap,
  stopsAttack,
  strikeText,
  syncLockedDice,
  type Strike,
  type TurnEntry,
} from '@/logic/character/play'
import { allyHurt, attacksOn, isCaughtOut, stopAttack, treat } from '@/logic/lobby/joinFight'
import type { Attack } from '@/logic/lobby/protocol'
import { describeCheck, rollCheck } from '@/logic/character/wounds'
import type { Character, CharacterSheet, MagicColor, RollRequirement, Spell } from '@/types'
import { DODGES, isMedicine, MOVES, type Ability, type Abilities } from './playAbilities'
import type { Fighter } from './fighter'

// Using abilities on the Play tab: which can be paid for with this turn's dice, picking those dice, and what comes of it.

export type Status =
  | WaysToPay
  /** Done for this turn, as it should be: a severe wound kept closed. */
  | { kind: 'done'; text: string }
  | { kind: 'not-rolled' }
  | { kind: 'cant'; text: string }
  | { kind: 'undecided' }

/** What casting it does to a target: the charge it uses is its roll. */
export function strikeOf(spell: Spell, damage = spell.damage): Strike {
  const { cost, save } = spell
  return { roll: cost, damage, save: save && { stat: save.stat, modifier: saveModifier(spell, save), half: save.half } }
}

export function useSpending(props: { character: Character; sheet: CharacterSheet }, fighter: Fighter, abilities: Abilities) {
  const {
    backUpWith, chargeMax, condition, diceText, enemies, isDue, isLucky, kit, kits, luckUsed, magic,
    marks, medicine, play, rolled, state, tooMuch, totalOf, turn, undo, unspent, waits,
  } = fighter
  const { cardAbilities, columns, shortOf } = abilities

  /** Why your health stops you from using it right now, or null. Down: only moving, recovering and severe wounds. */
  function blockedBy(ability: Ability): string | null {
    switch (state.value) {
      case 'dead':
        return 'Dead'
      case 'incapacitated':
        return 'Incapacitated'
      case 'down':
        return ability.key === MOVE.key || ability.key === RECOVER.key || ability.wound ? null : "You're down"
      case 'up':
        return null
    }
  }

  /** Why something else stops them from using it: too much to carry, armor, a trait, or being surprised. Or null. */
  function heldBackFrom(ability: Ability): string | null {
    if (tooMuch.value > 0) return 'You carry too much: drop something first'
    if (ability.type === 'reaction' && isCaughtOut(props.character.id)) return "Surprised: you can't react yet"
    if (ability.key === DODGES.key && !canDodgeIn(props.sheet.armor)) return "You can't dodge in heavy armor"
    const deed = {
      moves: ability.key === MOVE.key,
      defends: ability.type === 'reaction',
      attacks: ability.type === 'action' && ability.aimed,
      free: ability.spell !== undefined && !ability.spell.concentration,
    }
    return heldBack(props.character, marks, deed, allyHurt(play))
  }

  /** Coward: running away can't wait for the initiative. */
  const fleesNow = (ability: Ability) => ability.key === MOVE.key && mustFlee(props.character, marks)

  function statusOf(ability: Ability): Status {
    if (ability.cant) return { kind: 'cant', text: ability.cant }
    // Closed: also when the dice did it by themselves, while incapacitated.
    if (ability.wound && turn.rolled.length && isClosed(turn, ability.wound)) {
      return { kind: 'done', text: state.value === 'incapacitated' ? 'Closed by itself' : 'Closed for this turn' }
    }
    const blocked = blockedBy(ability)
    if (blocked) return { kind: 'cant', text: blocked }
    const held = heldBackFrom(ability)
    if (held) return { kind: 'cant', text: held }
    if (waits.value && ability.type === 'action' && !fleesNow(ability)) return { kind: 'cant', text: 'The enemies have the initiative' }
    if (isMedicine(ability.key) && medicine.value <= 0) return { kind: 'cant', text: "Medicine 0: you can't" }
    // A severe wound you got this turn: it starts next turn.
    if (ability.wound && turn.rolled.length && !isDue(ability.wound)) return { kind: 'used', text: 'Starts next turn' }
    if (ability.spell) return castStatus(ability.spell)
    // Moving and charging: any die will do, and you pick which. Charging, until that colour is full.
    const anyDie = ability.key === MOVE.key || ability.charge !== undefined
    if (!ability.roll && !anyDie) return { kind: 'undecided' }
    if (turn.rolled.length === 0) return { kind: 'not-rolled' }
    if (ability.charge && magic.charge[ability.charge] >= chargeMax(ability.charge)) return { kind: 'used', text: 'Full' }
    const ways = waysToPay(ability, turn, turn.theirRoll)
    if (ways.kind === 'used') return ability.wound ? { kind: 'done', text: ways.text } : ways
    const lacks = shortOf(ability)
    return lacks ? { kind: 'cant', text: lacks } : ways
  }

  /**
   * Casting: a ➡️ action, once per turn for each spell. It takes its cost in charge, and no dice; a concentration spell
   * also locks one of the dice you have left, of your choice.
   */
  function castStatus(spell: Spell): Status {
    if (spell.concentration && magic.held.some((held) => held.spell === spell.id)) {
      return { kind: 'used', text: 'Holding it' }
    }
    if (turn.uses[`spell/${spell.id}`]) return { kind: 'used', text: 'Cast this turn' }
    const color = spellColor(spell)
    const charge = magic.charge[color]
    if (charge < spell.cost) return { kind: 'short', text: `Costs ${spell.cost} ${color} charge: you have ${charge}` }
    if (!spell.concentration) return { kind: 'ready', options: [[]], usable: [], left: null }
    if (rolled.value.length === 0) return { kind: 'not-rolled' }
    const { options, usable } = payOptions(unspent.value, { dice: 'single' }, 1)
    if (options.length === 0) return { kind: 'short', text: 'No die left to lock for it' }
    return { kind: 'ready', options, usable, left: null }
  }

  const statuses = computed(() => {
    const all = columns.value.flatMap((column) => column.abilities)
    return Object.fromEntries(all.map((ability) => [ability.key, statusOf(ability)])) as Record<string, Status>
  })

  const status = (ability: Ability): Status => statuses.value[ability.key] ?? { kind: 'undecided' }
  const rollTarget = (roll: RollRequirement) => targetOf(roll, turn.theirRoll)

  function rollText(ability: Ability): string {
    if (ability.spell) {
      return `✨ ${ability.spell.cost} ${spellColor(ability.spell)}${ability.spell.concentration ? ' 🔒' : ''}`
    }
    if (!ability.roll) return '🎲 ?'
    if (ability.roll.dice === 'single' && ability.roll.min === 1) return '🎲 any die'
    const icon = ability.roll.dice === 'single' ? '🎲' : '🎲🎲'
    const text = ability.exact ? `${icon} exactly their roll` : describeRoll(ability.roll)
    const target = rollTarget(ability.roll)
    return ability.roll.opponentPlus !== undefined && target !== null ? `${text} = ${target}` : text
  }

  /** The ability under the pointer (or keyboard focus). */
  const hovered = ref<string | null>(null)

  /** A die button on the Move card, or a way to pay in the dialog, under the pointer. */
  const hoveredDice = ref<number[] | null>(null)

  /** The dialog for picking dice, when an ability can be paid for in more than one way. */
  const pickFor = ref<{ ability: Ability; options: number[][]; usable: number[] } | null>(null)

  /** Picked, or not after all. */
  function stopPicking() {
    pickFor.value = null
    hoveredDice.value = null
    answering.value = null
  }

  const outlined = computed<{ green: number[]; orange: number[] }>(() => {
    const green = hoveredDice.value ?? []
    if (pickFor.value) return { green, orange: pickFor.value.usable.filter((i) => !green.includes(i)) }
    if (green.length) return { green, orange: [] }
    const s = hovered.value ? statuses.value[hovered.value] : undefined
    if (s?.kind !== 'ready') return { green: [], orange: [] }
    return s.options.length === 1 ? { green: s.options[0], orange: [] } : { green: [], orange: s.usable }
  })

  /** The enemies' attacks not answered yet. */
  const attacks = computed(() => attacksOn(props.character.id))

  /** The one a reaction is picked for. Null: the first. */
  const answering = ref<string | null>(null)

  /** The reactions that can stop an attack, with the dice left: for the buttons next to it. */
  function defencesFor(attack: Attack): { key: string; name: string; use: () => void }[] {
    if (state.value !== 'up') return []
    return [...cardAbilities.value, DODGES].filter(stopsAttack).flatMap((ability) => {
      if (ability.cant || heldBackFrom(ability)) return []
      const ways = waysToPay(ability, turn, attack.roll)
      if (ways.kind !== 'ready' || shortOf(ability)) return []
      const cost = ways.options.length === 1 ? diceText(ways.options[0]) : `${ways.options.length} ways`
      return [{ key: ability.key, name: `${ability.name} (${cost})`, use: () => defend(attack, ability) }]
    })
  }

  function defend(attack: Attack, ability: Ability) {
    turn.theirRoll = attack.roll
    answering.value = attack.id
    use(ability)
  }

  /** One way to pay: used straight away. More, or a medical kit it can use up: opens the dialog to pick. */
  function use(ability: Ability) {
    const s = status(ability)
    if (s.kind !== 'ready') return
    if (s.options.length === 1 && !(isMedicine(ability.key) && kits.value.length)) {
      spend(ability, s.options[0])
      return
    }
    pickFor.value = { ability, options: s.options, usable: s.usable }
    hovered.value = null
  }

  /** `lucky`: it's the same check again, with today's luck. */
  function spend(ability: Ability, dice: number[], lucky = false) {
    const before = snap(condition)
    const magicBefore = snap(magic)
    const roll = totalOf(dice)
    for (const i of dice) {
      const die = turn.rolled[i]
      if (die) die.spent = true
    }
    turn.uses = { ...turn.uses, [ability.key]: (turn.uses[ability.key] ?? 0) + 1 }
    const entry: Omit<TurnEntry, 'id'> = { key: ability.key, name: ability.name, dice, ability: true }
    if (lucky) {
      entry.lucky = true
      luckUsed.value = true
    }
    const marksBefore = snap(marks)
    if (fleesNow(ability)) marks.fled = true
    else if (ability.type === 'action') {
      // Without the initiative, one action to attack back. Acting also means not passing after all.
      if (turn.mayCounter) entry.counterBefore = true
      turn.mayCounter = false
      turn.passedAt = null
    }
    if (ability.charge) {
      entry.magicBefore = magicBefore
      entry.note = chargeWith(ability.charge, roll)
    }
    if (ability.spell) {
      entry.magicBefore = magicBefore
      entry.note = cast(ability.spell, dice[0], ability.damage)
    }
    if (ability.aimed) {
      entry.strike = ability.spell
        ? strikeOf(ability.spell, ability.damage ?? null)
        : { roll, damage: ability.damage ?? null, save: null, ignores: ability.ignores, lowers: ability.lowers }
      entry.note ??= strikeText(entry.strike)
      entry.aiming = enemies.value.length > 0
      entry.several = hitsMore(ability.effect)
    }
    if (ability.ammo) {
      const { item, count } = ability.ammo
      entry.usedUp = { id: item.id, count }
      changeCharacter(props.character.id, (character) => takeThing(character, { kind: 'items', id: item.id }, count))
    }
    if (ability.from) Object.assign(marks, snap(afterUse(ability.from.card, ability.from.action, marks)))
    // Outside a lobby, defending is how the app knows they were attacked.
    if (stopsAttack(ability)) marks.attacked = true
    if (JSON.stringify(marksBefore) !== JSON.stringify(marks)) entry.marksBefore = marksBefore
    if (ability.weapon) doWeaponMove(play, props.character, ability.weapon, entry)
    // Recover and Treat: the app rolls the Medicine check. It uses up the picked medical kit.
    if (isMedicine(ability.key)) {
      const used = kit.value
      entry.check = rollCheck(medicine.value, used?.medicine ?? 0)
      const result = describeCheck(entry.check, 'Medicine')
      let came = ''
      if (entry.check.passed && ability.patient) {
        const { characterId, name, wound } = ability.patient
        entry.treatment = treat(characterId, roll)
        entry.patient = characterId
        came = entry.treatment ? `${name}'s wound ${wound} → ${Math.max(0, wound - roll)}` : 'but no connection to the GM'
      } else if (entry.check.passed) {
        came = ability.key === RECOVER.key ? healBy(condition, roll, backUpWith.value) : `their wound goes down by ${roll}`
      }
      if (ability.patient) entry.name = `Treat ${ability.patient.name}`
      entry.note = came ? `passed, ${came}` : `failed, d20 ${entry.check.roll}`
      entry.detail = came ? `${result}, ${came}` : result
      if (used) {
        entry.usedUp = { id: used.id, count: 1 }
        entry.note += usedKits(used)
        entry.detail += usedKits(used)
        changeCharacter(props.character.id, (character) => takeThing(character, { kind: 'items', id: used.id }))
      }
      if (ability.key === RECOVER.key && entry.check.passed) entry.before = before
    }
    // A reaction that stops the enemy's attack answers it: the GM is told.
    const attack = stopsAttack(ability) ? attacks.value.find(({ id }) => id === answering.value) ?? attacks.value[0] : undefined
    answering.value = null
    if (attack) {
      entry.note = [`against ${attack.from}`, entry.note].filter(Boolean).join(', ')
      stopAttack(props.character.id, attack, entry)
    }
    log(turn, entry)
    if (ability.wound) turn.log[turn.log.length - 1].note = closedText(openPart(turn, ability.wound)) || 'closed'
    lastSpent = { ability, dice }
  }

  /** What was used last: Lucky can do its check again. */
  let lastSpent: { ability: Ability; dice: number[] } | null = null

  /** Lucky: the last thing was a check that failed, and today's reroll is left. */
  const canReroll = computed(() => {
    const last = turn.log.at(-1)
    return isLucky.value && !luckUsed.value && last?.check?.passed === false && (last.key === CHECK || lastSpent?.ability.key === last.key)
  })

  /** Rolls that check again: as if the first time didn't happen. */
  function rerollCheck() {
    if (!canReroll.value) return
    const again = lastSpent
    const isConstitution = turn.log.at(-1)?.key === CHECK
    undo()
    if (!isConstitution) {
      if (again) spend(again.ability, again.dice, true)
      return
    }
    constitutionCheck(play, props.sheet)
    luckUsed.value = true
    turn.log[turn.log.length - 1].lucky = true
  }

  /** Spends one die on moving further. */
  function moveWith(index: number) {
    if (turn.rolled[index]?.spent !== false || status(MOVES).kind !== 'ready') return
    hoveredDice.value = null
    spend(MOVES, [index])
  }

  /** A die spent on charging: it adds what it shows, up to the magic value. Says what came of it, e.g. "blue 6/6, 1 lost". */
  function chargeWith(color: MagicColor, amount: number): string {
    const max = chargeMax(color)
    const { to, lost } = addCharge(magic.charge[color], amount, max)
    magic.charge[color] = to
    return `${color} ${to}/${max}${lost ? `, ${lost} lost` : ''}`
  }

  /** Spends one die on charging, from the Charge card. */
  function chargeDie(ability: Ability, index: number) {
    if (turn.rolled[index]?.spent !== false) return
    hoveredDice.value = null
    spend(ability, [index])
  }

  /** Casting: it takes its cost in charge. A concentration spell also locks a die: `lock`, by its place in the roll. */
  function cast(spell: Spell, lock: number | undefined, damage: number | undefined): string {
    const color = spellColor(spell)
    magic.charge[color] -= spell.cost
    const parts = [`${spell.cost} ${color} charge`]
    if (damage !== undefined) parts.push(`${damage} damage`)
    const die = lock === undefined ? undefined : turn.rolled[lock]
    if (spell.concentration && die && lock !== undefined) {
      const id = Math.max(0, ...magic.held.map((held) => held.id)) + 1
      magic.held.push({ id, spell: spell.id, value: die.value, size: die.size, dieIndex: lock })
      parts.push(`held with a ${die.value}`)
      syncLockedDice(magic, turn.rolled)
    }
    return parts.join(', ')
  }

  return {
    canReroll, rerollCheck,
    chargeDie, defencesFor, hovered, hoveredDice, moveWith, outlined, pickFor, rollText, spend,
    status, stopPicking, use,
  }
}

export type Spending = ReturnType<typeof useSpending>
