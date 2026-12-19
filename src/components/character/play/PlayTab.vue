<script setup lang="ts">
// Draft: everything needed at the table during a fight, on one page.
// Kept apart from the rest on purpose, styles included, so it's easy to change or take out:
// to remove it, delete this file, logic/character/playState.ts and the lines marked "Play tab (draft)" in CharacterSheet.vue.
// (logic/character/wounds.ts and logic/character/magic.ts are the health, wounds and casting rules: they can stay.)
import { computed, nextTick, ref, watch } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import MagicDiamond from '@/components/character/MagicDiamond.vue'
import SourceList from '@/components/shared/SourceList.vue'
import { MAGIC_VALUES, magicOf, spellColor } from '@/data/magic'
import { PROFICIENCY_GROUPS } from '@/data/proficiencies'
import { INCAPACITATED_OVER, KILLING_BLOW_FROM, MEDICAL_KITS, SEVERITY_DIVISOR, WOUND_BASE } from '@/data/rules'
import { describeCasting, describeNeeds, missingNeeds, spellEdge } from '@/data/spells'
import { findCard, isUnarmed, nextUnlock, unlockedActions } from '@/data/weapons'
import { equippedCards, withLevels } from '@/logic/character/character'
import { balanceColumns, useColumnCount } from '@/logic/shared/columns'
import { describeDice, describeRoll } from '@/logic/character/dice'
import { addCharge, concentrationHit, type HeldSpell, type MagicState } from '@/logic/character/magic'
import { useCondition, useMagic, useWeaponState, type WeaponState } from '@/logic/character/playState'
import {
  describeCheck,
  endCombat,
  healWound,
  hitOutcome,
  bleedingOut,
  closeByThemselves,
  inDanger,
  rollCheck,
  stateOf,
  takeHit,
  type CheckResult,
  type Condition,
  type ConditionState,
  type HitOutcome,
  type SevereWound,
} from '@/logic/character/wounds'
import type {
  ActionType,
  Character,
  CharacterSheet,
  MagicColor,
  MagicName,
  Proficiency,
  RolledDie,
  RollRequirement,
  Spell,
} from '@/types'

const props = defineProps<{
  character: Character
  sheet: CharacterSheet
  /** This turn's dice. The same as on the Equipment tab: a die spent here is spent there too. */
  rolled: RolledDie[]
  opponentRoll: number | null
}>()

const emit = defineEmits<{ roll: []; 'update:opponentRoll': [value: number | null] }>()

// ---------- Health and wounds: saved in the browser (logic/character/playState), rules in logic/character/wounds ----------

const condition = useCondition(props.character.id, props.sheet.health)

// After an edit lowers your health, you can't have more than that.
watch(
  () => props.sheet.health,
  (max) => {
    if (condition.health > max) condition.health = max
  },
  { immediate: true },
)

const state = computed(() => stateOf(condition))
/** Down or incapacitated: a wound to heal. */
const isDown = computed(() => state.value === 'down' || state.value === 'incapacitated')
/** Incapacitated with a wound over 20: a killing blow can land, and actively hurting means a Constitution check. */
const danger = computed(() => inDanger(condition))
const medicine = computed(() => props.sheet.proficiencies.Medicine ?? 0)
/** Back up with as much health as your Constitution (no more than your health). */
const backUpWith = computed(() => Math.min(props.sheet.stats.Constitution, props.sheet.health))

// ---------- Magic: charge and held spells, saved in the browser too (Rules/Combat/Casting Spells) ----------

const magic = useMagic(props.character.id)

/** The most charge you can hold in a colour: that magic value. */
const chargeMax = (color: MagicColor) => props.sheet.magic[magicOf(color).name] ?? 0

// After an edit lowers a magic value, you can't hold more charge than that.
watch(
  () => props.sheet.magic,
  (values) => {
    for (const m of MAGIC_VALUES) if (magic.charge[m.color] > values[m.name]) magic.charge[m.color] = values[m.name]
  },
  { immediate: true, deep: true },
)

/** Charge held, by magic value: for the diamond. */
const chargeByName = computed(
  () => Object.fromEntries(MAGIC_VALUES.map((m) => [m.name, magic.charge[m.color]])) as Record<MagicName, number>,
)
/** Any colour you can charge. */
const canCharge = computed(() => MAGIC_VALUES.some((m) => chargeMax(m.color) > 0))
const hasMagic = computed(() => canCharge.value || props.sheet.spells.length > 0 || magic.held.length > 0)

// ---------- Abilities: everything on the cards, plus what anyone can do ----------

interface Ability {
  key: string
  name: string
  type: ActionType
  /** Where it comes from: a card's name, or "Anyone". */
  source: string
  /** Left out when the cost isn't decided yet. */
  roll?: RollRequirement
  perTurn: number | 'unlimited'
  effect: string
  /** What it deals when it hits: the card's or the spell's number. */
  damage?: number
  /** Why it can't be used at all, e.g. a spell you no longer have the magic for. */
  cant?: string
  /** The roll has to be hit exactly: more doesn't count (a dodge). */
  exact?: boolean
  /** Keeping this severe wound closed. */
  wound?: SevereWound
  /** Charging this colour: like Move, any die will do. */
  charge?: MagicColor
  /** Casting this spell: it costs charge, not dice. A concentration spell also locks a die. */
  spell?: Spell
  /** Sheathing, drawing or picking up your weapon: where it is afterwards. */
  weapon?: WeaponState
}

/**
 * What anyone can do (see Rules/Combat).
 * Move: spend any die to move further; it adds what it shows. It has no roll to reach, so its card works differently.
 */
const MOVE: Ability = {
  key: 'anyone/Move',
  name: 'Move',
  type: 'action',
  source: 'Anyone',
  perTurn: 'unlimited',
  effect: 'Spend a die to move further: it adds what it shows.',
}
/** Dodge: their roll exactly, dice added together if you like. */
const DODGE: Ability = {
  key: 'anyone/Dodge',
  name: 'Dodge',
  type: 'reaction',
  source: 'Anyone',
  roll: { dice: 'combined', opponentPlus: 0 },
  exact: true,
  perTurn: 'unlimited',
  effect: 'You get out of the way of the attack.',
}
/** While down: a Medicine check per die. Pass, and the wound goes down by what the die shows. */
const RECOVER: Ability = {
  key: 'anyone/Recover',
  name: 'Recover',
  type: 'action',
  source: 'Anyone',
  roll: { dice: 'single', min: 1 },
  perTurn: 'unlimited',
  effect: 'A Medicine check with any die: pass, and your wound goes down by what it shows.',
}
/** The same check, on someone else who's down. */
const TREAT: Ability = {
  key: 'anyone/Treat',
  name: 'Treat a wound',
  type: 'action',
  source: 'Anyone',
  roll: { dice: 'single', min: 1 },
  perTurn: 'unlimited',
  effect:
    "A Medicine check with any die, on someone who's down or incapacitated: pass, and their wound goes down by what it shows.",
}
const MEDICINE_CHECKS = [RECOVER.key, TREAT.key]

/** Each severe wound: every turn, its own dice adding up to at least its severity, or it deals damage. */
const woundAbilities = computed(() =>
  condition.severe.map(
    (wound, n): Ability => ({
      key: `wound/${wound.id}`,
      name: condition.severe.length > 1 ? `Keep wound ${n + 1} closed` : 'Keep your wound closed',
      type: 'action',
      source: 'Severe wound',
      roll: { dice: 'combined', min: wound.severity },
      perTurn: 1,
      effect: `Severity ${wound.severity}: spend dice adding up to ${wound.severity} or more, or it deals damage this turn.`,
      wound,
    }),
  ),
)

// ---------- Dropping or sheathing your weapon: you fight with your fists (Rules/Equipment/Weapons#Fighting with your fists) ----------
// Dropping it is free, and keeps your shield. Sheathing it puts your shield away too, for a die. Picking it up again
// costs a die, and so does drawing it, unless you have Quick Draw.

const weaponState = useWeaponState(props.character.id)

/** The weapon card picked: null when that's no weapon, your fists already. */
const ownWeapon = computed(() => (isUnarmed(props.character.weapon) ? null : findCard(props.character.weapon)))

/** The trait that makes drawing a sheathed weapon free. */
const QUICK_DRAW = 'Quick Draw'
const quickDraw = computed(() => props.character.traits.includes(QUICK_DRAW))

/** What you fight with now: your fists while your weapon is dropped (with your shield) or sheathed (without). */
const cards = computed(() =>
  ownWeapon.value && weaponState.value !== 'hand'
    ? withLevels(equippedCards(props.character, weaponState.value), props.sheet.proficiencies, props.character.studiedWeapons)
    : props.sheet.cards,
)

/** Whether a shield goes away with the weapon when it's sheathed. */
const shieldToo = computed(() => props.sheet.cards.some(({ card }) => card.kind === 'shield'))

/** Sheathing, picking up or drawing your weapon: any die will do. Drawing with Quick Draw is free: a button instead. */
const weaponAbilities = computed<Ability[]>(() => {
  const weapon = ownWeapon.value
  if (!weapon) return []
  const base = { type: 'action' as const, source: weapon.name, roll: { dice: 'single' as const, min: 1 }, perTurn: 'unlimited' as const }
  if (weaponState.value === 'hand') {
    return [
      {
        ...base,
        key: 'weapon/sheathe',
        name: shieldToo.value ? `Sheathe your ${weapon.name} and shield` : `Sheathe your ${weapon.name}`,
        effect: `Any die: put it away${shieldToo.value ? ', with your shield,' : ''} and fight with your fists. Drawing it again costs a die${quickDraw.value ? ', but not with Quick Draw' : ''}.`,
        weapon: 'sheathed',
      },
    ]
  }
  if (weaponState.value === 'dropped') {
    return [{ ...base, key: 'weapon/pick-up', name: `Pick up your ${weapon.name}`, effect: 'Any die: stand next to it, and have it back in your hands.', weapon: 'hand' }]
  }
  if (quickDraw.value) return []
  return [{ ...base, key: 'weapon/draw', name: `Draw your ${weapon.name}`, effect: `Any die: have it back in your hands${shieldToo.value ? ', with your shield' : ''}.`, weapon: 'hand' }]
})

/** Dropping it costs nothing, and neither does drawing it with Quick Draw: in this turn's list, so Undo takes it back. */
function moveWeapon(to: WeaponState, name: string) {
  const weaponBefore = weaponState.value
  weaponState.value = to
  turnLog.value = [...turnLog.value, { key: `weapon/${to}`, name, dice: [], ability: false, weaponBefore }]
}

/** Only the actions your proficiency unlocks (Rules/Equipment/Weapons#Unlocking actions), each with its damage. */
const cardAbilities = computed<Ability[]>(() =>
  cards.value.flatMap(({ card, level }) =>
    unlockedActions(card, level).map((action) => ({
      key: `${card.name}/${action.name}`,
      name: action.name,
      type: action.type,
      source: card.name,
      roll: action.roll,
      perTurn: action.perTurn,
      effect: action.effect,
      damage: action.damage ?? undefined,
    })),
  ),
)

/** Under the abilities: how much of each card is unlocked, and what's next. */
const cardNotes = computed(() =>
  cards.value.map(({ card, level }) => {
    if (level === 0) return `${card.proficiency} 0: you can't use your ${card.name} yet.`
    const next = nextUnlock(card, level)
    const open = `${card.name}: ${unlockedActions(card, level).length} of ${card.actions.length} actions at ${card.proficiency} ${level}`
    return next ? `${open}. Next: ${next.name}, at ${next.unlock}.` : `${open}.`
  }),
)

/** Charging: one per colour you can hold charge in. */
const chargeAbilities = computed(() =>
  MAGIC_VALUES.filter((m) => chargeMax(m.color) > 0).map(
    (m): Ability => ({
      key: `charge/${m.color}`,
      name: `Charge ${m.short.toLowerCase()}`,
      type: 'action',
      source: m.name,
      perTurn: 'unlimited',
      effect: `Spend a die: it adds what it shows to your ${m.short.toLowerCase()} charge, up to ${chargeMax(m.color)}.`,
      charge: m.color,
    }),
  ),
)

/** Casting each spell you hold. */
const spellAbilities = computed(() =>
  props.sheet.spells.map((spell): Ability => {
    const missing = missingNeeds(spell, props.sheet)
    return {
      key: `spell/${spell.name}`,
      name: spell.name,
      type: 'action',
      source: spell.group,
      perTurn: 'unlimited',
      effect: spell.description,
      damage: spell.damage ?? undefined,
      spell,
      cant: missing.length ? `Missing ${missing.join(', ')}` : undefined,
    }
  }),
)

const columns = computed(() => [
  {
    title: 'Actions',
    icon: '➡️',
    hint: 'Something you do',
    abilities: [...cardAbilities.value.filter((a) => a.type === 'action'), MOVE, TREAT, ...weaponAbilities.value],
  },
  {
    title: 'Reactions',
    icon: '↩️',
    hint: "Interferes with someone else's action",
    abilities: [...cardAbilities.value.filter((a) => a.type === 'reaction'), DODGE],
  },
  // Only with magic: charging and casting
  {
    title: 'Magic',
    icon: '✨',
    hint: 'Charging up, and casting spells with the charge',
    abilities: [...chargeAbilities.value, ...spellAbilities.value],
  },
  // Only while you're down or have severe wounds
  {
    title: 'Wounds',
    icon: '🩹',
    hint: 'Recovering, and keeping severe wounds closed',
    abilities: [...(isDown.value ? [RECOVER] : []), ...woundAbilities.value],
  },
].filter((column) => column.abilities.length > 0))

// ---------- This turn: dice left, uses per ability, and what was used ----------

/** Times each ability was used this turn, by key. */
const uses = ref<Record<string, number>>({})

/** Something used or something that happened this turn: an ability, a hit, a heal. */
interface TurnEntry {
  key: string
  name: string
  /**
   * The dice it took, by index. None for what happened to you, like a hit.
   * The list doesn't show a spell's locked die: its number changes.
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
}
const turnLog = ref<TurnEntry[]>([])

/** A wound over 20 and actively hurting when the turn started: a Constitution check is due (see Health). */
const saveDue = ref(false)

/**
 * The severe wounds you had when this turn started: each deals damage now, unless it's kept closed.
 * One you get later in the turn starts on your next turn. (Opening the tab mid-turn: the ones you have.)
 */
const dueIds = ref<number[]>(props.rolled.length ? condition.severe.map((wound) => wound.id) : [])

// A new roll (here or on the Equipment tab) starts a new turn.
watch(
  () => props.rolled,
  () => {
    uses.value = {}
    turnLog.value = []
    // Held spells keep their dice: those are out of this turn's roll.
    lockHeldDice()
    saveDue.value = bleedingOut(condition) && condition.hurting
    dueIds.value = state.value === 'dead' ? [] : condition.severe.map((wound) => wound.id)
    // Incapacitated: the dice keep severe wounds closed by themselves, the body trying to save itself.
    if (state.value === 'incapacitated') {
      for (const closing of closeByThemselves(unspent.value, condition.severe)) {
        const ability = woundAbilities.value.find((a) => a.wound?.id === closing.wound.id)
        if (ability) spend(ability, closing.dice, 'by itself')
      }
    }
  },
)

const unspent = computed(() =>
  props.rolled.map((die, index) => ({ index, value: die.value, spent: die.spent })).filter((die) => !die.spent),
)

/** The number a roll has to reach, or null while it depends on their roll and that isn't known. */
function targetOf(roll: RollRequirement): number | null {
  if (roll.opponentPlus === undefined) return roll.min ?? null
  return props.opponentRoll === null ? null : props.opponentRoll + roll.opponentPlus
}

/**
 * Every way to pay for a roll with the dice left. Each way is a list of dice, by index.
 * One die: each die that reaches it. Added together: each set of dice that reaches it with no die to spare
 * (paying 2 + 3 + 6 for a 4+ isn't offered). Exact (a dodge): each set that hits it exactly.
 * Dice showing the same numbers count as one way. Cheapest first: the smallest total, then the fewest dice.
 * `usable`: every die that could take part, including the ones left out as the same as another.
 */
function payOptions(roll: RollRequirement, target: number, exact = false): { options: number[][]; usable: number[] } {
  const dice = unspent.value
  const pays = (total: number) => (exact ? total === target : total >= target)
  const found: { total: number; picked: { index: number; value: number }[] }[] = []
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

type Status =
  /** `options`: the ways to pay (one: used straight away; more: you pick). `usable`: every die that could pay. */
  | { kind: 'ready'; options: number[][]; usable: number[]; left: number | null }
  | { kind: 'short'; text: string }
  | { kind: 'used'; text: string }
  /** Done for this turn, as it should be: a severe wound kept closed. */
  | { kind: 'done'; text: string }
  | { kind: 'their-roll' }
  | { kind: 'not-rolled' }
  | { kind: 'cant'; text: string }
  | { kind: 'undecided' }

function shortText(roll: RollRequirement, target: number, exact: boolean): string {
  if (exact) return roll.dice === 'single' ? `Needs exactly ${target} on one die` : `Can't make exactly ${target}`
  return roll.dice === 'single' ? `Needs a ${target}+ on one die` : `Needs ${target} in total`
}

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

function statusOf(ability: Ability): Status {
  if (ability.cant) return { kind: 'cant', text: ability.cant }
  // Closed: also when the dice did it by themselves, while incapacitated.
  if (ability.wound && props.rolled.length && isClosed(ability.wound)) {
    return { kind: 'done', text: state.value === 'incapacitated' ? 'Closed by itself' : 'Closed for this turn' }
  }
  const blocked = blockedBy(ability)
  if (blocked) return { kind: 'cant', text: blocked }
  if (MEDICINE_CHECKS.includes(ability.key) && medicine.value <= 0) return { kind: 'cant', text: "Medicine 0: you can't" }
  // A severe wound you got this turn: it starts next turn. Took its damage instead: too late to close it.
  if (ability.wound && props.rolled.length && !isClosed(ability.wound)) {
    if (!dueIds.value.includes(ability.wound.id)) return { kind: 'used', text: 'Starts next turn' }
    if (openDamageTaken.value) return { kind: 'used', text: 'Took its damage this turn' }
  }
  // Charging: any die will do, like Move, until that colour is full.
  if (ability.charge) {
    if (props.rolled.length === 0) return { kind: 'not-rolled' }
    if (magic.charge[ability.charge] >= chargeMax(ability.charge)) return { kind: 'used', text: 'Full' }
    if (unspent.value.length === 0) return { kind: 'short', text: 'No dice left' }
    const each = unspent.value.map((die) => [die.index])
    return { kind: 'ready', options: each, usable: each.flat(), left: null }
  }
  if (ability.spell) return castStatus(ability.spell)
  // Move: any die will do, and you pick which (see the Move card).
  if (ability.key === MOVE.key) {
    if (props.rolled.length === 0) return { kind: 'not-rolled' }
    if (unspent.value.length === 0) return { kind: 'short', text: 'No dice left' }
    const each = unspent.value.map((die) => [die.index])
    return { kind: 'ready', options: each, usable: each.flat(), left: null }
  }
  if (!ability.roll) return { kind: 'undecided' }
  if (props.rolled.length === 0) return { kind: 'not-rolled' }
  const left = ability.perTurn === 'unlimited' ? null : ability.perTurn - (uses.value[ability.key] ?? 0)
  if (left !== null && left <= 0) {
    return ability.wound
      ? { kind: 'done', text: 'Closed for this turn' }
      : { kind: 'used', text: `Used ${ability.perTurn}× this turn` }
  }
  const target = targetOf(ability.roll)
  if (target === null) return { kind: 'their-roll' }
  const { options, usable } = payOptions(ability.roll, target, ability.exact)
  if (options.length === 0) return { kind: 'short', text: shortText(ability.roll, target, ability.exact ?? false) }
  return { kind: 'ready', options, usable, left }
}

/**
 * Casting: a ➡️ action that costs charge, not dice, as often as the charge lasts.
 * A concentration spell also locks an unspent die: each number you could lock is a way, lowest first.
 */
function castStatus(spell: Spell): Status {
  if (spell.concentration && magic.held.some((held) => held.spell === spell.name)) {
    return { kind: 'used', text: 'Holding it' }
  }
  if (props.rolled.length === 0) return { kind: 'not-rolled' }
  const color = spellColor(spell)
  const have = magic.charge[color]
  if (have < spell.cost) return { kind: 'short', text: `Needs ${spell.cost} ${color} charge: you have ${have}` }
  if (!spell.concentration) return { kind: 'ready', options: [[]], usable: [], left: null }
  if (unspent.value.length === 0) return { kind: 'short', text: 'Needs a die to lock' }
  const seen = new Set<number>()
  const options = [...unspent.value]
    .sort((a, b) => a.value - b.value)
    .filter((die) => !seen.has(die.value) && seen.add(die.value))
    .map((die) => [die.index])
  return { kind: 'ready', options, usable: unspent.value.map((die) => die.index), left: null }
}

const statuses = computed(() => {
  const all = columns.value.flatMap((column) => column.abilities)
  return Object.fromEntries(all.map((ability) => [ability.key, statusOf(ability)])) as Record<string, Status>
})

const status = (ability: Ability): Status => statuses.value[ability.key] ?? { kind: 'undecided' }

const readyCount = (abilities: Ability[]) => abilities.filter((a) => status(a).kind === 'ready').length

function diceText(indices: number[]): string {
  return indices.map((i) => props.rolled[i]?.value ?? '?').join(' + ')
}

function statusText(ability: Ability): string {
  const s = status(ability)
  switch (s.kind) {
    case 'ready': {
      if (ability.key === MOVE.key || ability.charge) return 'Pick a die to add'
      if (ability.spell) {
        const cost = `${ability.spell.cost} ${spellColor(ability.spell)}`
        if (!ability.spell.concentration) return `Cast for ${cost} charge`
        return s.options.length === 1
          ? `Cast for ${cost}, locking your ${diceText(s.options[0])}`
          : `Cast for ${cost}: pick a die to lock`
      }
      const how = s.options.length === 1 ? `Uses ${diceText(s.options[0])}` : `Pick your dice: ${s.options.length} ways`
      // A severe wound is once a turn anyway: "1 left" says nothing.
      const left = s.left !== null && !ability.wound ? ` · ${s.left} left` : ''
      return `${how}${left}`
    }
    case 'short':
    case 'used':
    case 'done':
    case 'cant':
      return s.text
    case 'their-roll':
      return 'Type their roll first'
    case 'not-rolled':
      return 'Roll first'
    case 'undecided':
      return 'Cost not decided yet'
  }
}

function rollText(ability: Ability): string {
  if (ability.spell) {
    return `✨ ${ability.spell.cost} ${spellColor(ability.spell)}${ability.spell.concentration ? ' + 🔒 a die' : ''}`
  }
  if (!ability.roll) return '🎲 ?'
  if (ability.roll.dice === 'single' && ability.roll.min === 1) return '🎲 any die'
  const icon = ability.roll.dice === 'single' ? '🎲' : '🎲🎲'
  const text = ability.exact ? `${icon} exactly their roll` : describeRoll(ability.roll)
  const target = targetOf(ability.roll)
  return ability.roll.opponentPlus !== undefined && target !== null ? `${text} = ${target}` : text
}

const perTurnText = (ability: Ability) =>
  ability.perTurn === 'unlimited' ? 'no limit' : `${ability.perTurn}× per turn`

/** The roll, in the hover tip: Move and charging also say what the die does. */
const tipRoll = (ability: Ability) =>
  ability.key === MOVE.key || ability.charge ? '🎲 any die: + what it shows' : rollText(ability)

// ---------- Which dice to outline in the bar ----------
// Green: the dice that will be used. Orange: dice that could be used, when there's more than one way to pay.

/** The ability under the pointer (or keyboard focus). */
const hovered = ref<string | null>(null)
/** A die button on the Move card, or a way to pay in the dialog, under the pointer. */
const hoveredDice = ref<number[] | null>(null)

/** The dialog for picking dice, when an ability can be paid for in more than one way. */
const pickFor = ref<{ ability: Ability; options: number[][]; usable: number[] } | null>(null)
const pickDialog = ref<HTMLDialogElement | null>(null)

const outlined = computed<{ green: number[]; orange: number[] }>(() => {
  const green = hoveredDice.value ?? []
  if (pickFor.value) return { green, orange: pickFor.value.usable.filter((i) => !green.includes(i)) }
  if (green.length) return { green, orange: [] }
  const s = hovered.value ? statuses.value[hovered.value] : undefined
  if (s?.kind !== 'ready') return { green: [], orange: [] }
  return s.options.length === 1 ? { green: s.options[0], orange: [] } : { green: [], orange: s.usable }
})

/** `note`: what came of it, for this turn's list, e.g. "by itself". */
function spend(ability: Ability, dice: number[], note?: string) {
  const before = snapshot()
  const magicBefore = snapMagic()
  for (const i of dice) {
    const die = props.rolled[i]
    if (die) die.spent = true
  }
  uses.value = { ...uses.value, [ability.key]: (uses.value[ability.key] ?? 0) + 1 }
  const entry: TurnEntry = { key: ability.key, name: ability.name, dice, ability: true, note }
  if (ability.charge) {
    entry.magicBefore = magicBefore
    entry.note = chargeWith(ability.charge, totalOf(dice))
  }
  if (ability.spell) {
    entry.magicBefore = magicBefore
    entry.note = cast(ability.spell, dice[0])
  }
  if (ability.weapon) {
    entry.weaponBefore = weaponState.value
    weaponState.value = ability.weapon
  }
  // Recover and Treat: the app rolls the Medicine check, with your medical kit.
  if (MEDICINE_CHECKS.includes(ability.key)) {
    const amount = totalOf(dice)
    entry.check = rollCheck(medicine.value, condition.kit)
    const result = describeCheck(entry.check, 'Medicine')
    const came = !entry.check.passed
      ? ''
      : ability.key === TREAT.key
        ? `their wound goes down by ${amount}`
        : healBy(amount)
    entry.note = came ? `passed, ${came}` : 'failed'
    entry.detail = came ? `${result}, ${came}` : result
    if (ability.key === RECOVER.key && entry.check.passed) entry.before = before
  }
  turnLog.value = [...turnLog.value, entry]
}

/** One way to pay: used straight away. More: opens the dialog to pick which dice. */
function use(ability: Ability) {
  const s = status(ability)
  if (s.kind !== 'ready') return
  if (s.options.length === 1) {
    spend(ability, s.options[0])
    return
  }
  pickFor.value = { ability, options: s.options, usable: s.usable }
  hovered.value = null
  // Opened once its contents are drawn, so the first way to pay gets the focus.
  void nextTick(() => {
    if (pickFor.value && !pickDialog.value?.open) pickDialog.value?.showModal()
  })
}

function closePick() {
  pickDialog.value?.close()
  pickFor.value = null
  hoveredDice.value = null
}

function pick(option: number[]) {
  if (pickFor.value) spend(pickFor.value.ability, option)
  closePick()
}

/**
 * Closed by the browser: Esc. Its "close" event comes a moment later, so it's only acted on when the dialog is still
 * closed, not when it has been opened again for another ability in the meantime.
 */
function onPickClosed() {
  if (!pickDialog.value?.open) closePick()
}

/** A click on the dim backdrop lands on the dialog itself: the contents are inside a padded box. */
function onDialogClick(event: MouseEvent) {
  if (event.target === pickDialog.value) closePick()
}

/** What a way to pay leaves you with, e.g. "6 + 3", or "nothing". */
function keepsText(option: number[]): string {
  const rest = unspent.value.filter((die) => !option.includes(die.index)).map((die) => die.index)
  return rest.length ? diceText(rest) : 'nothing'
}

const totalOf = (option: number[]) => option.reduce((sum, i) => sum + (props.rolled[i]?.value ?? 0), 0)

/** Spends one die on moving further. */
function moveWith(index: number) {
  if (props.rolled[index]?.spent !== false) return
  hoveredDice.value = null
  spend(MOVE, [index])
}

/** Movement this turn: your species' movement, plus every die spent on Move. Undo takes a die back off. */
const movementFromDice = computed(() =>
  turnLog.value
    .filter((entry) => entry.key === MOVE.key)
    .flatMap((entry) => entry.dice)
    .reduce((sum, i) => sum + (props.rolled[i]?.value ?? 0), 0),
)
const movementNow = computed(() => props.sheet.movement + movementFromDice.value)

/** Takes back the last thing this turn: an ability's dice and use, and any change to health and wounds. */
function undo() {
  const last = turnLog.value.at(-1)
  if (!last) return
  for (const i of last.dice) {
    const die = props.rolled[i]
    if (die) die.spent = false
  }
  if (last.ability) uses.value = { ...uses.value, [last.key]: Math.max(0, (uses.value[last.key] ?? 1) - 1) }
  if (last.before) Object.assign(condition, last.before)
  if (last.magicBefore) {
    Object.assign(magic, last.magicBefore)
    syncLockedDice()
  }
  if (last.weaponBefore) weaponState.value = last.weaponBefore
  turnLog.value = turnLog.value.slice(0, -1)
}

function onTheirRoll(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  emit('update:opponentRoll', Number.isFinite(value) && value > 0 ? value : null)
}

// ---------- Health: hits, wounds, recovering ----------

const healthLow = computed(() => condition.health <= Math.ceil(props.sheet.health / 4))

const STATE_LABELS: Record<ConditionState, string> = {
  up: 'Fighting',
  down: 'Down',
  incapacitated: 'Incapacitated',
  dead: 'Dead',
}
const stateLabel = computed(() => STATE_LABELS[state.value])

/** "3 health, your Constitution" */
const backUpText = computed(
  () =>
    `${backUpWith.value} health${backUpWith.value === props.sheet.stats.Constitution ? ', your Constitution' : ''}`,
)

const stateText = computed(() => {
  switch (state.value) {
    case 'up':
      return ''
    case 'down':
      return `You can't fight: your dice can only move you, recover and keep severe wounds closed (🩹 Wounds). Heal the wound to 0 to get back up, with ${backUpText.value}.`
    case 'incapacitated':
      return `You can't do anything, and you're out for the rest of the combat. Each turn your dice keep severe wounds closed by themselves. ${
        danger.value
          ? `With a wound of ${KILLING_BLOW_FROM} or more, a killing blow can land: others can still treat you.`
          : `Your wound is below ${KILLING_BLOW_FROM}, so you're out of danger.`
      }`
    case 'dead':
      return 'A mistake? Undo it below.'
  }
})

/** Under the wound: what it means. */
const woundStatText = computed(() => {
  if (state.value !== 'incapacitated') return `over ${INCAPACITATED_OVER}: incapacitated`
  return danger.value ? `${KILLING_BLOW_FROM} or more: in danger` : 'out of danger'
})

/** A copy of health and wounds, for Undo. */
const snapshot = (): Condition => JSON.parse(JSON.stringify(condition)) as Condition

const KEYS = { adjust: 'event/adjust', save: 'event/save', open: 'event/open', over: 'event/over' }

/** Something that happened to you, in this turn's list, so Undo can take it back. */
function record(
  key: string,
  name: string,
  before: Condition | undefined,
  more: Pick<TurnEntry, 'note' | 'detail' | 'check' | 'magicBefore'> = {},
) {
  turnLog.value = [...turnLog.value, { key, name, dice: [], ability: false, before, ...more }]
}

/** The last thing that changed health or wounds: what the Undo button under Health takes back. */
const lastChange = computed(() => {
  const last = turnLog.value.at(-1)
  return last?.before ? last : null
})

/** Takes `amount` off the wound, and says what came of it. */
function healBy(amount: number): string {
  const from = condition.wound
  const wasInDanger = inDanger(condition)
  const { backUp } = healWound(condition, amount, backUpWith.value)
  if (backUp) return `back up, with ${condition.health} health`
  const healed = `wound ${from} → ${condition.wound}`
  if (!condition.out) return healed
  if (condition.wound === 0) return `${healed}: up again once the combat is over`
  return wasInDanger && !inDanger(condition) ? `${healed}, out of danger` : healed
}

/**
 * What damage does. In full: how the wound and the severe wound add up, for the preview under Health.
 * E.g. "down, wound 13, severe wound 2", or in full "down, wound 3 + 3 overkill + 7 their roll = 13, a severe wound:
 * (3 + 7) ÷ 4 = 2".
 */
function outcomeText(outcome: HitOutcome, full = false): string {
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

/** The damage typed in under Health, and what the hit would do. */
const hitDamage = ref<number | null>(null)
const hitPreview = computed(() =>
  hitDamage.value && state.value !== 'dead' ? hitOutcome(condition, hitDamage.value, props.opponentRoll ?? 0) : null,
)

function numberFrom(event: Event): number | null {
  const value = Number((event.target as HTMLInputElement).value)
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : null
}

function onTakeHit() {
  if (!hitDamage.value || state.value === 'dead') return
  const before = snapshot()
  const magicBefore = magic.held.length ? snapMagic() : undefined
  const outcome = takeHit(condition, hitDamage.value, props.opponentRoll ?? 0)
  const held = hitConcentration(props.opponentRoll ?? 0)
  record('event/hit', `Hit for ${hitDamage.value}`, before, {
    note: [outcomeText(outcome), ...held].join(', '),
    magicBefore,
  })
  hitDamage.value = null
}

/** The − and + next to health: small corrections. Clicks in a row add up to one line this turn. */
function adjustHealth(by: 1 | -1) {
  if (state.value !== 'up') return
  // Down to 0: like a hit with no roll
  if (by < 0 && condition.health <= 1) {
    const before = snapshot()
    record('event/hit', 'Lost 1 health', before, { note: outcomeText(takeHit(condition, 1, 0)) })
    return
  }
  const to = Math.min(props.sheet.health, condition.health + by)
  if (to === condition.health) return
  const last = turnLog.value.at(-1)
  const merging = last?.key === KEYS.adjust && last.before !== undefined
  const before = merging && last.before ? last.before : snapshot()
  condition.health = to
  const change = to - before.health
  const kept = merging ? turnLog.value.slice(0, -1) : turnLog.value
  if (change === 0) {
    turnLog.value = kept
    return
  }
  const name = change < 0 ? `Lost ${-change} health` : `Healed ${change}`
  turnLog.value = [...kept, { key: KEYS.adjust, name, dice: [], ability: false, before }]
}

/** Someone else passed a Medicine check on you. */
const treatedAmount = ref<number | null>(null)

function onTreatedBy() {
  if (!treatedAmount.value || !isDown.value) return
  const before = snapshot()
  const amount = treatedAmount.value
  record('event/treated', `Treated for ${amount}`, before, { note: healBy(amount) })
  treatedAmount.value = null
}

/** "Medicine 2: a d20 of 5 or lower passes" */
const medicineText = computed(() =>
  medicine.value > 0
    ? `Medicine ${medicine.value}: a d20 of ${medicine.value + condition.kit} or lower passes`
    : "Medicine 0: you can't treat wounds",
)

/** The last Recover or Treat this turn, to show how its check went. */
const lastMedicine = computed(() => lastEntry((entry) => MEDICINE_CHECKS.includes(entry.key)))

/** The latest entry this turn that matches. */
function lastEntry(matches: (entry: TurnEntry) => boolean): TurnEntry | null {
  return [...turnLog.value].reverse().find(matches) ?? null
}

// Severe wounds: at the start of every turn, each one deals damage unless it's kept closed with dice.

const isClosed = (wound: SevereWound) => (uses.value[`wound/${wound.id}`] ?? 0) > 0
/** The ones that deal damage this turn unless they're kept closed: the ones you had when the turn started. */
const dueWounds = computed(() =>
  props.rolled.length ? condition.severe.filter((wound) => dueIds.value.includes(wound.id)) : [],
)
const closedCount = computed(() => dueWounds.value.filter(isClosed).length)
const openWounds = computed(() => dueWounds.value.filter((wound) => !isClosed(wound)))
/** How much damage an open severe wound deals isn't decided yet: its severity, for now. */
const openDamage = computed(() => openWounds.value.reduce((sum, wound) => sum + wound.severity, 0))
const openDamageTaken = computed(() => turnLog.value.some((entry) => entry.key === KEYS.open))
const openDamageDue = computed(() => state.value !== 'dead' && openWounds.value.length > 0 && !openDamageTaken.value)

/** The open ones deal their damage. It can take you down, but doesn't leave another severe wound: it isn't a hit. */
function takeOpenDamage() {
  if (!openDamageDue.value) return
  const before = snapshot()
  const amount = openDamage.value
  const count = openWounds.value.length
  const outcome = takeHit(condition, amount, 0, false)
  record(KEYS.open, count > 1 ? `${count} open wounds` : 'Open wound', before, {
    note: `${amount} damage, ${outcomeText(outcome)}`,
  })
}

/** How a severe wound is doing this turn, under Health. */
function woundStatus(wound: SevereWound): { text: string; tone: 'ok' | 'todo' | 'muted' } {
  if (isClosed(wound)) return { text: 'Closed this turn', tone: 'ok' }
  if (!dueIds.value.includes(wound.id)) return { text: 'Starts next turn', tone: 'muted' }
  if (openDamageTaken.value) return { text: 'Took its damage this turn', tone: 'todo' }
  return { text: `Open: ${wound.severity} damage unless closed`, tone: 'todo' }
}

function removeSevere(wound: SevereWound) {
  const before = snapshot()
  condition.severe = condition.severe.filter((w) => w.id !== wound.id)
  record('event/healed', 'Severe wound removed', before, { note: `severity ${wound.severity}` })
}

function killingBlow() {
  const before = snapshot()
  condition.dead = true
  record('event/killed', 'Killing blow', before, { note: 'dead' })
}

/**
 * A wound over 20 and actively hurting: a Constitution check at the start of every turn, or you die.
 * Due: you were both when this turn's dice were rolled. It can also be rolled by hand, e.g. when "hurting" was ticked late.
 */
const lastSave = computed(() => lastEntry((entry) => entry.key === KEYS.save))
const canSave = computed(() => bleedingOut(condition) && condition.hurting && !lastSave.value)
const needsSave = computed(() => canSave.value && saveDue.value)

function rollSave() {
  const before = snapshot()
  const check = rollCheck(props.sheet.stats.Constitution, Math.max(0, condition.tended || 0))
  if (!check.passed) condition.dead = true
  const came = check.passed ? 'passed, you hold on' : 'failed, you die'
  record(KEYS.save, 'Constitution check', before, {
    note: came,
    detail: `${describeCheck(check, 'Constitution')}${check.passed ? ', you hold on' : ', you die'}`,
    check,
  })
}

const isFull = computed(() => state.value === 'up' && condition.health === props.sheet.health)

/** Incapacitated: out until the combat is over. Then back up if the wound is healed, or still down. */
function onCombatOver() {
  const before = snapshot()
  const { backUp } = endCombat(condition, backUpWith.value)
  record(KEYS.over, 'Combat over', before, {
    note: backUp ? `back up, with ${condition.health} health` : `still down, wound ${condition.wound}`,
  })
}

/** Back to full health, e.g. after a fight. Severe wounds stay: they're treated in downtime. */
function fullHealth() {
  const before = snapshot()
  Object.assign(condition, {
    health: props.sheet.health,
    wound: 0,
    down: false,
    out: false,
    dead: false,
    hurting: false,
    tended: 0,
  })
  record('event/full', 'Back to full health', before)
}

// ---------- Magic: charging, casting and concentration ----------

/** A copy of charge and held spells, for Undo. */
const snapMagic = (): MagicState => JSON.parse(JSON.stringify(magic)) as MagicState

/** A die spent on charging: it adds what it shows, up to the magic value. Says what came of it, e.g. "blue 6/6, 1 lost". */
function chargeWith(color: MagicColor, amount: number): string {
  const max = chargeMax(color)
  const { to, lost } = addCharge(magic.charge[color], amount, max)
  magic.charge[color] = to
  return `${color} ${to}/${max}${lost ? `, ${lost} lost` : ''}`
}

/** Spends one die on charging, from the Charge card. */
function chargeDie(ability: Ability, index: number) {
  if (props.rolled[index]?.spent !== false) return
  hoveredDice.value = null
  spend(ability, [index])
}

/** "Spend this 4: blue 3 → 6, 1 lost" */
function chargeTitle(color: MagicColor, value: number): string {
  const have = magic.charge[color]
  const { to, lost } = addCharge(have, value, chargeMax(color))
  return `Spend this ${value}: ${color} ${have} → ${to}${lost ? `, ${lost} lost` : ''}`
}

/** Casting: the charge goes, and a concentration spell locks the die it was given. */
function cast(spell: Spell, lockIndex: number | undefined): string {
  const color = spellColor(spell)
  magic.charge[color] -= spell.cost
  const parts = [`${spell.cost} ${color}`]
  if (spell.damage !== null) parts.push(`damage ${spell.damage}`)
  const die = lockIndex === undefined ? undefined : props.rolled[lockIndex]
  if (spell.concentration && die && lockIndex !== undefined) {
    const id = Math.max(0, ...magic.held.map((held) => held.id)) + 1
    magic.held.push({ id, spell: spell.name, value: die.value, size: die.size, dieIndex: lockIndex })
    parts.push(`held with a ${die.value}`)
    syncLockedDice()
  }
  return parts.join(', ')
}

/**
 * Puts each held spell's die in this turn's roll: a die of the same size (or any, if none is left) shows the locked
 * number and can't be spent. Ones already placed in this roll stay where they are.
 */
function lockHeldDice() {
  const taken = new Set<number>()
  for (const held of magic.held) {
    const i = held.dieIndex
    if (i !== null && props.rolled[i]?.locked && !taken.has(i)) taken.add(i)
    else held.dieIndex = null
  }
  const free = (i: number) => !taken.has(i) && props.rolled[i]?.spent === false
  for (const held of magic.held) {
    if (held.dieIndex !== null) continue
    let i = props.rolled.findIndex((die, n) => free(n) && die.size === held.size)
    if (i < 0) i = props.rolled.findIndex((_, n) => free(n))
    if (i < 0) continue
    taken.add(i)
    held.dieIndex = i
  }
  syncLockedDice()
}

/** Makes this turn's dice match the held spells. A die let go of stays spent this turn: it's free from the next. */
function syncLockedDice() {
  props.rolled.forEach((die, i) => {
    const held = magic.held.find((h) => h.dieIndex === i)
    if (held) Object.assign(die, { value: held.value, spent: true, locked: true })
    else if (die.locked) die.locked = false
  })
}

// Opening the tab in the middle of a turn: the held spells take their dice now.
if (props.rolled.length) lockHeldDice()

/** A hit, with their roll: it breaks each held spell it beats, and takes 1 off the others' dice. */
function hitConcentration(theirRoll: number): string[] {
  const notes: string[] = []
  const kept: HeldSpell[] = []
  for (const held of magic.held) {
    const result = concentrationHit(held, theirRoll)
    if (result.broken) {
      notes.push(`${held.spell} broken`)
      continue
    }
    held.value = result.to
    kept.push(held)
    notes.push(`${held.spell} ${result.from} → ${result.to}`)
  }
  magic.held = kept
  syncLockedDice()
  return notes
}

/** What the hit typed in under Health would do to the held spells. */
const concentrationPreview = computed(() => {
  if (!hitPreview.value || magic.held.length === 0) return ''
  const theirRoll = props.opponentRoll ?? 0
  return magic.held
    .map((held) => {
      const result = concentrationHit(held, theirRoll)
      return result.broken
        ? `${held.spell} breaks (their ${theirRoll} beats your ${held.value})`
        : `${held.spell}'s die ${result.from} → ${result.to}`
    })
    .join(', ')
})

/** Letting go of a held spell, whenever you like. */
function letGo(held: HeldSpell) {
  const magicBefore = snapMagic()
  magic.held = magic.held.filter((h) => h.id !== held.id)
  syncLockedDice()
  record('event/let-go', `Let go of ${held.spell}`, undefined, { magicBefore })
}

/** Back to no charge, e.g. to fix a mistake from an earlier turn. */
function clearCharge() {
  const magicBefore = snapMagic()
  for (const m of MAGIC_VALUES) magic.charge[m.color] = 0
  record('event/clear-charge', 'Charge cleared', undefined, { magicBefore })
}

const anyCharge = computed(() => MAGIC_VALUES.some((m) => magic.charge[m.color] > 0))

// ---------- Movement ----------

const MOVEMENT = PROFICIENCY_GROUPS.find((group) => group.name === 'Movement')?.proficiencies ?? []

/**
 * Traits whose effect is about how you move, e.g. Slowed.
 * Not traits that only add to a movement proficiency (Crystal Miner's +2 Climbing): that's in the number already.
 */
const movementTraits = computed(() =>
  props.sheet.traits.filter((trait) => /\b(speed|movement|move|moves|moving)\b/i.test(trait.effects)),
)

// ---------- Checks: proficiencies above 0, highest first, in balanced columns ----------

const value = (p: Proficiency) => props.sheet.proficiencies[p.name] ?? 0

const checkGroups = computed(() =>
  PROFICIENCY_GROUPS.map((group) => ({
    name: group.name,
    items: group.proficiencies.filter((p) => value(p) > 0).sort((a, b) => value(b) - value(a)),
  })).filter((group) => group.items.length > 0),
)

const checksEl = ref<HTMLElement | null>(null)
const checkColumnCount = useColumnCount(checksEl, 140, 21)
const checkColumns = computed(() =>
  balanceColumns(checkGroups.value, checkColumnCount.value, (group) => group.items.length * 4 + 5),
)

const highest = computed(() => Math.max(0, ...checkGroups.value.flatMap((group) => group.items.map(value))))

/** 1 to 4: how close to their best. Darker is stronger (the same shading as the creator's summary). */
function tier(p: Proficiency): number {
  return highest.value ? Math.max(1, Math.ceil((value(p) / highest.value) * 4)) : 1
}
</script>

<template>
  <div class="stack play" role="tabpanel">
    <!-- On top, and stays there while scrolling: dice, what's been used, and health -->
    <div class="panel play-bar">
      <HelpButton title="Play (draft)" wide>
        <p>Everything for a fight on one page. A draft, to try out at the table.</p>
        <p>
          <strong>Dice:</strong> roll at the start of every turn. They're the same dice as on the Equipment tab. Click a
          die to mark it used, and again to take it back.
        </p>
        <p>
          <strong>Abilities:</strong> green ones can be paid for with the dice you have left. Grey ones can't be paid for,
          or are used up for this turn.
        </p>
        <p>
          Hover one to see its dice. With only one way to pay, they're outlined green and a click uses them. With more
          than one, the dice that could pay are outlined orange, and a click asks which to use.
        </p>
        <p>For ↩️ reactions against their roll, like a parry or a dodge, type their roll first.</p>
        <p>
          <strong>Move:</strong> your species' movement comes free every turn. To go further, pick a die on the Move card:
          it adds what it shows.
        </p>
        <p><strong>Dodge:</strong> hit their roll exactly. Dice can be added together; more doesn't count.</p>
        <p>
          <strong>Getting hit:</strong> under Health, type the damage and their roll, and take the hit. At 0 health
          you're down, with a wound: only Move and 🩹 Wounds work. Heal the wound to 0 and you're back up, with your
          Constitution as health.
        </p>
        <p>
          <strong>Severe wounds:</strong> a hit that takes you down, or hits you while you're down, can leave one. Every
          turn, keep each closed with dice under 🩹 Wounds, or take its damage with the red button on top.
        </p>
        <p>
          <strong>Weapons:</strong> only the actions your proficiency unlocks are listed, each with its damage. Under the
          abilities: what unlocks next.
        </p>
        <p>
          <strong>Magic:</strong> spend a die on ✨ Charge: it adds what it shows to that colour, up to your magic value.
          Charge stays until you use it. Casting costs charge, no dice. A 🔒 concentration spell also locks a die: it
          keeps its number every turn while you hold the spell. A hit with a higher roll breaks it; any other hit takes
          1 off.
        </p>
        <p><strong>Undo last</strong> takes back the last thing this turn: an ability, a hit or a heal.</p>
        <p>
          Health, wounds, charge and held spells are saved in this browser. This turn's dice aren't: they're gone when
          you leave the character.
        </p>
      </HelpButton>

      <div class="play-bar-top">
        <div class="play-title">
          <h2>Energy dice</h2>
          <span class="muted small">
            {{ describeDice(character.dice) }}<span v-if="sheet.bonusDice.length"> + {{ describeDice(sheet.bonusDice) }}</span>
          </span>
        </div>
        <div class="play-vitals">
          <div class="play-movement-now" :title="`${sheet.movement} from your species, + ${movementFromDice} from dice`">
            <span class="muted small">Movement</span>
            <strong>{{ movementNow }}</strong>
          </div>
          <div
            v-if="dueWounds.length && state !== 'dead'"
            class="play-movement-now"
            title="Severe wounds kept closed this turn"
          >
            <span class="muted small">Wounds closed</span>
            <strong :class="{ open: closedCount < dueWounds.length }">{{ closedCount }}/{{ dueWounds.length }}</strong>
          </div>
          <div v-if="state === 'up'" class="play-health" :class="{ low: healthLow, zero: condition.health === 0 }">
            <span class="muted small">Health</span>
            <button type="button" class="small" aria-label="Lose 1 health" @click="adjustHealth(-1)">−</button>
            <strong>{{ condition.health }}</strong>
            <span class="muted small">/ {{ sheet.health }}</span>
            <button
              type="button"
              class="small"
              aria-label="Heal 1"
              :disabled="condition.health >= sheet.health"
              @click="adjustHealth(1)"
            >
              +
            </button>
          </div>
          <div v-else class="play-health zero" :title="stateText">
            <span class="play-state" :class="`is-${state}`">{{ stateLabel }}</span>
            <template v-if="state !== 'dead'">
              <span class="muted small">Wound</span>
              <strong>{{ condition.wound }}</strong>
            </template>
          </div>
          <button
            v-if="openDamageDue"
            type="button"
            class="small play-alert"
            :title="
              state === 'incapacitated'
                ? 'You can\'t keep them closed while incapacitated'
                : 'Keep them closed under 🩹 Wounds, or take their damage'
            "
            @click="takeOpenDamage"
          >
            {{ openWounds.length > 1 ? `${openWounds.length} open wounds` : 'Open wound' }}: take {{ openDamage }} damage
          </button>
          <button v-if="needsSave" type="button" class="small play-alert" @click="rollSave">
            Roll your Constitution check
          </button>
          <MagicDiamond v-if="canCharge" class="play-charge" :values="chargeByName" :max="sheet.magic" size="small" />
        </div>
      </div>

      <div class="play-dice-row">
        <button type="button" class="primary" @click="emit('roll')">{{ rolled.length ? 'New turn' : 'Roll energy dice' }}</button>
        <ul v-if="rolled.length" class="dice">
          <li v-for="(die, i) in rolled" :key="i">
            <button
              type="button"
              class="die-face rolled"
              :class="{
                spent: die.spent,
                bonus: die.bonus,
                locked: die.locked,
                planned: outlined.green.includes(i),
                possible: outlined.orange.includes(i),
              }"
              :title="
                die.locked
                  ? `Locked: holding ${magic.held.find((h) => h.dieIndex === i)?.spell ?? 'a spell'}. Let go of it under Magic`
                  : die.spent
                    ? 'Used. Click to take it back'
                    : 'Click to mark it used'
              "
              @click="die.locked || (die.spent = !die.spent)"
            >
              <span v-if="die.locked" class="play-lock" aria-hidden="true">🔒</span>{{ die.value }}<small>d{{ die.size }}</small>
            </button>
          </li>
        </ul>
        <span v-if="rolled.length" class="play-left" :class="{ none: unspent.length === 0 }">
          {{ unspent.length }} of {{ rolled.length }} left
        </span>
      </div>

      <div v-if="rolled.length || turnLog.length" class="play-turn-row">
        <label class="inline small">
          Their roll
          <input class="narrow" type="number" min="1" :value="opponentRoll ?? ''" @input="onTheirRoll" />
        </label>
        <p class="small play-log">
          <span class="muted">This turn:</span>
          <template v-if="turnLog.length">
            <span v-for="(entry, n) in turnLog" :key="n" class="play-log-entry">{{ entry.name }}<template v-if="entry.dice.length && !entry.key.startsWith('spell/')"> ({{ diceText(entry.dice) }})</template><span v-if="entry.note" class="play-log-note">: {{ entry.note }}</span></span>
          </template>
          <span v-else class="muted">nothing used yet</span>
        </p>
        <button type="button" class="small" :disabled="turnLog.length === 0" @click="undo">Undo last</button>
      </div>
    </div>

    <!-- Abilities: click one you can use. Green: you can pay for it now. Grey: you can't. -->
    <div class="panel">
      <div class="panel-head">
        <h2>Abilities</h2>
        <span v-if="!rolled.length" class="muted small">Roll your dice to see what you can do this turn</span>
      </div>
      <p v-if="cards.length === 0" class="muted small">No weapon or shield yet: add them with Edit.</p>
      <p v-for="note in cardNotes" :key="note" class="muted small play-unlocks">{{ note }}</p>
      <div v-if="ownWeapon" class="row wrap play-drop">
        <template v-if="weaponState === 'hand'">
          <button type="button" class="small" @click="moveWeapon('dropped', `Dropped your ${ownWeapon.name}`)">
            Drop your {{ ownWeapon.name }}
          </button>
          <span class="muted small">Free: fight with your fists. Sheathing it costs a die (➡️ Actions).</span>
        </template>
        <template v-else-if="weaponState === 'sheathed' && quickDraw">
          <button type="button" class="small" @click="moveWeapon('hand', `Drew your ${ownWeapon.name}`)">
            Draw your {{ ownWeapon.name }}
          </button>
          <span class="muted small">Sheathed: you fight with your fists. Quick Draw: drawing it is free.</span>
        </template>
        <template v-else>
          <span class="muted small">
            {{
              weaponState === 'dropped'
                ? `Dropped: you fight with your fists. Picking it up costs a die (➡️ Actions).`
                : `Sheathed: you fight with your fists. Drawing it costs a die (➡️ Actions).`
            }}
          </span>
          <button type="button" class="small link-button" @click="moveWeapon('hand', `${ownWeapon.name} back in hand`)">
            Outside a fight: back in your hands
          </button>
        </template>
      </div>
      <div class="play-columns">
        <section v-for="column in columns" :key="column.title">
          <h3 class="play-column-head">
            <span :title="column.hint">{{ column.icon }} {{ column.title }}</span>
            <span v-if="rolled.length" class="play-ready-count">{{ readyCount(column.abilities) }} ready</span>
          </h3>
          <p v-if="column.abilities.length === 0" class="muted small">None on your cards.</p>
          <ul class="play-abilities">
            <!-- Each ability is one line: its name and what it needs. The rest shows on hover. -->
            <InfoTip v-for="ability in column.abilities" :key="ability.key" as="li" :focusable="false">
              <!-- Move: no roll to reach, any die will do, so you pick which -->
              <div
                v-if="ability.key === MOVE.key"
                class="play-ability play-move"
                :class="`is-${status(ability).kind}`"
                @pointerenter="hovered = ability.key"
                @pointerleave="hovered = null"
              >
                <span class="play-ability-head">
                  <strong>{{ ability.name }}</strong>
                  <span class="play-roll">🎲 any die</span>
                </span>
                <span v-if="status(ability).kind === 'ready'" class="play-move-dice">
                  <button
                    v-for="die in unspent"
                    :key="die.index"
                    type="button"
                    class="small"
                    :title="`Spend this ${die.value} to move ${die.value} further`"
                    @click="moveWith(die.index)"
                    @pointerenter="hoveredDice = [die.index]"
                    @pointerleave="hoveredDice = null"
                    @focus="hoveredDice = [die.index]"
                    @blur="hoveredDice = null"
                  >
                    +{{ die.value }}
                  </button>
                </span>
              </div>
              <!-- Charging: like Move, any die will do. What's over the magic value is lost. -->
              <div
                v-else-if="ability.charge"
                class="play-ability play-move play-charge-card"
                :class="[`is-${status(ability).kind}`, ability.charge]"
                @pointerenter="hovered = ability.key"
                @pointerleave="hovered = null"
              >
                <span class="play-ability-head">
                  <strong>{{ ability.name }}</strong>
                  <span class="play-roll">🎲 any die</span>
                </span>
                <span v-if="status(ability).kind === 'ready'" class="play-move-dice">
                  <button
                    v-for="die in unspent"
                    :key="die.index"
                    type="button"
                    class="small"
                    :title="chargeTitle(ability.charge, die.value)"
                    @click="chargeDie(ability, die.index)"
                    @pointerenter="hoveredDice = [die.index]"
                    @pointerleave="hoveredDice = null"
                    @focus="hoveredDice = [die.index]"
                    @blur="hoveredDice = null"
                  >
                    +{{ die.value }}
                  </button>
                </span>
              </div>
              <button
                v-else
                type="button"
                class="play-ability"
                :class="`is-${status(ability).kind}`"
                :disabled="status(ability).kind !== 'ready'"
                @click="use(ability)"
                @pointerenter="hovered = ability.key"
                @pointerleave="hovered = null"
                @focus="hovered = ability.key"
                @blur="hovered = null"
              >
                <span class="play-ability-head">
                  <strong>{{ ability.name }}</strong>
                  <span class="play-roll">{{ rollText(ability) }}</span>
                </span>
              </button>
              <template #tip>
                <p class="tip-title">{{ ability.name }}</p>
                <p class="tip-muted">
                  {{ ability.source }} · {{ tipRoll(ability) }}<template v-if="ability.damage !== undefined">
                    · damage {{ ability.damage }}</template> · {{ perTurnText(ability) }}
                </p>
                <p v-if="ability.key === MOVE.key">
                  Movement this turn: <strong>{{ movementNow }}</strong> ({{ sheet.movement }} from your
                  species<template v-if="movementFromDice"> + {{ movementFromDice }} from dice</template>).
                </p>
                <p v-else-if="ability.charge">
                  Charge: <strong>{{ magic.charge[ability.charge] }}</strong> of {{ chargeMax(ability.charge) }}.
                  {{ ability.effect }}
                </p>
                <p v-else>{{ ability.effect }}</p>
                <p class="play-tip-status" :class="`is-${status(ability).kind}`">{{ statusText(ability) }}</p>
              </template>
            </InfoTip>
          </ul>
        </section>
      </div>
    </div>

    <div class="two-columns play-pair">
      <!-- Health: hits, wounds, recovering and severe wounds (Rules/Combat/Health and Wounds) -->
      <div class="panel stack">
        <div class="panel-head">
          <h2>Health</h2>
          <span class="play-state" :class="`is-${state}`">{{ stateLabel }}</span>
        </div>
        <div class="play-movement-sum">
          <span class="mini-stat">
            <span>Health</span>
            <strong :class="{ zero: condition.health === 0 }">{{ condition.health }}</strong>
            <span>of {{ sheet.health }}</span>
          </span>
          <span v-if="condition.down" class="mini-stat play-wound-stat">
            <span>Wound</span>
            <strong>{{ condition.wound }}</strong>
            <span>{{ woundStatText }}</span>
          </span>
        </div>
        <p v-if="stateText" class="small play-state-text">{{ stateText }}</p>

        <!-- Taking a hit: their roll goes into the wound when it takes you down -->
        <form v-if="state !== 'dead'" class="play-form" @submit.prevent="onTakeHit">
          <label class="inline small">
            Hit for
            <input class="narrow" type="number" min="1" :value="hitDamage ?? ''" @input="hitDamage = numberFrom($event)" />
          </label>
          <label class="inline small">
            Their roll
            <input class="narrow" type="number" min="1" :value="opponentRoll ?? ''" @input="onTheirRoll" />
          </label>
          <button type="submit" class="small" :disabled="!hitPreview">Take the hit</button>
        </form>
        <p v-if="hitPreview" class="small play-preview">This hit: {{ outcomeText(hitPreview, true) }}</p>
        <p v-if="concentrationPreview" class="small play-preview">Concentration: {{ concentrationPreview }}</p>

        <!-- Someone else treating you -->
        <form v-if="isDown" class="play-form" @submit.prevent="onTreatedBy">
          <label class="inline small">
            Someone treated you with a
            <input
              class="narrow"
              type="number"
              min="1"
              :value="treatedAmount ?? ''"
              @input="treatedAmount = numberFrom($event)"
            />
          </label>
          <button type="submit" class="small" :disabled="!treatedAmount">Take it off the wound</button>
        </form>

        <div class="play-form">
          <label class="inline small">
            Medical kit
            <select v-model.number="condition.kit">
              <option v-for="kit in MEDICAL_KITS" :key="kit.easier" :value="kit.easier">
                {{ kit.name }}{{ kit.easier ? ` (${kit.easier} easier)` : '' }}
              </option>
            </select>
          </label>
          <span class="small muted">{{ medicineText }}</span>
        </div>
        <p v-if="lastMedicine" class="small play-check" :class="lastMedicine.check?.passed ? 'passed' : 'failed'">
          <strong>{{ lastMedicine.name }} ({{ diceText(lastMedicine.dice) }}):</strong> {{ lastMedicine.detail ?? lastMedicine.note }}
        </p>

        <!-- Severe wounds: kept closed every turn, or they deal damage, until they're treated in downtime -->
        <template v-if="condition.severe.length">
          <h3 class="play-subhead">Severe wounds</h3>
          <ul class="play-wounds">
            <li v-for="(wound, n) in condition.severe" :key="wound.id">
              <span>
                <strong>{{ condition.severe.length > 1 ? `Wound ${n + 1}` : 'Wound' }}</strong> · severity {{ wound.severity }}
              </span>
              <span v-if="rolled.length && state !== 'dead'" class="small" :class="`play-${woundStatus(wound).tone}`">
                {{ woundStatus(wound).text }}
              </span>
              <button type="button" class="small" title="Treated in downtime, or given by mistake" @click="removeSevere(wound)">
                Remove
              </button>
            </li>
          </ul>
          <p class="muted small">
            At the start of every turn, each one deals damage unless it gets its own dice adding up to at least its
            severity, under 🩹 Wounds. How much damage isn't decided yet: the app uses its severity.
          </p>
        </template>

        <!-- A wound over 20: a killing blow, and the Constitution check when actively hurting -->
        <div v-if="danger" class="play-danger stack">
          <p class="small">
            <strong>Killing blow:</strong> an enemy can choose to go for one. It has to declare it first, so your allies
            can step in: attack or distract it, shield you, take the hit, use magic. If nobody stops it, it succeeds.
          </p>
          <div><button type="button" class="small" @click="killingBlow">A killing blow landed</button></div>
        </div>
        <template v-if="isDown">
          <label class="inline small">
            <input v-model="condition.hurting" type="checkbox" />
            Actively hurting, e.g. bleeding or poisoned
          </label>
          <p v-if="condition.hurting" class="muted small">
            With a wound over {{ INCAPACITATED_OVER }}: a Constitution check at the start of every turn, or you die. How
            bleeding and poisoning work isn't decided yet.
          </p>
          <label v-if="condition.hurting" class="inline small">
            Someone tends to you: the check is
            <input v-model.number="condition.tended" class="narrow" type="number" min="0" max="20" />
            easier
          </label>
          <p v-if="condition.hurting" class="muted small">How much easier isn't decided yet: the GM says.</p>
          <div v-if="canSave">
            <button type="button" class="small" :class="{ 'play-alert': needsSave }" @click="rollSave">
              Roll your Constitution check ({{ sheet.stats.Constitution }} or lower{{
                condition.tended > 0 ? `, ${condition.tended} easier` : ''
              }})
            </button>
          </div>
        </template>
        <p v-if="lastSave" class="small play-check" :class="lastSave.check?.passed ? 'passed' : 'failed'">
          <strong>Constitution check:</strong> {{ lastSave.detail ?? lastSave.note }}
        </p>

        <div class="row wrap play-health-foot">
          <button v-if="lastChange" type="button" class="small" @click="undo">Undo: {{ lastChange.name }}</button>
          <button
            v-if="state === 'incapacitated'"
            type="button"
            class="small"
            title="No longer out: back up if your wound is healed, or still down"
            @click="onCombatOver"
          >
            The combat is over
          </button>
          <button type="button" class="small" :disabled="isFull" @click="fullHealth">Back to full health</button>
        </div>
      </div>

      <!-- Movement: your species' movement every turn, plus any dice spent on Move -->
      <div class="panel stack">
        <div class="panel-head">
          <h2>Movement</h2>
          <span class="muted small">{{ movementNow }} this turn</span>
        </div>
        <div class="play-movement-sum">
          <InfoTip class="mini-stat">
            <span>From your species</span>
            <strong>{{ sheet.movement }}</strong>
            <template #tip>
              <p class="tip-title">Movement</p>
              <p class="tip-muted">What you get every turn without spending dice.</p>
              <SourceList :lines="sheet.sources.Movement" :total="sheet.movement" />
            </template>
          </InfoTip>
          <span aria-hidden="true">+</span>
          <span class="mini-stat">
            <span>From dice</span>
            <strong :class="{ zero: movementFromDice === 0 }">{{ movementFromDice }}</strong>
          </span>
          <span aria-hidden="true">=</span>
          <span class="mini-stat play-movement-total">
            <span>This turn</span>
            <strong>{{ movementNow }}</strong>
          </span>
        </div>
        <p class="muted small">
          Spend a die on ➡️ Move to go further: it adds what it shows, so a 3 is 3 meters more. Pick the die on the Move card.
        </p>
        <h3 class="play-subhead">Movement checks</h3>
        <ul class="play-chips">
          <InfoTip v-for="p in MOVEMENT" :key="p.name" as="li" class="mini-stat">
            <span>{{ p.name }}</span>
            <strong :class="{ zero: value(p) === 0 }">{{ value(p) }}</strong>
            <template #tip>
              <p class="tip-title">{{ p.name }}</p>
              <p class="tip-muted">{{ p.covers }}</p>
              <SourceList :lines="sheet.sources[p.name]" :total="value(p)" />
            </template>
          </InfoTip>
        </ul>
        <ul v-if="movementTraits.length" class="play-notes small">
          <li v-for="trait in movementTraits" :key="trait.name">
            <strong>{{ trait.name }}:</strong> {{ trait.effects }}
          </li>
        </ul>
        <p class="muted small">Movement is in meters. Not decided yet: how much movement each species gets.</p>
      </div>
    </div>

    <!-- Magic: charge per colour, the spells being held with their locked dice, and the spells you know -->
    <div class="panel stack">
      <div class="panel-head">
        <h2>Magic</h2>
        <span class="muted small">{{ sheet.spells.length }} of {{ sheet.spellSlots }} spells</span>
      </div>
      <p v-if="!hasMagic" class="muted small">No magic values or spells.</p>
      <div v-else class="play-magic">
        <div class="play-magic-charge">
          <MagicDiamond :values="chargeByName" :max="sheet.magic" caption="Charge" />
          <button type="button" class="small" :disabled="!anyCharge" @click="clearCharge">Clear charge</button>
        </div>
        <div class="stack play-magic-held">
          <h3 class="play-subhead">Concentration</h3>
          <p v-if="magic.held.length === 0" class="muted small">
            Not holding a spell. Casting a 🔒 concentration spell locks one of your dice.
          </p>
          <ul v-else class="play-wounds">
            <li v-for="held in magic.held" :key="held.id">
              <span>
                <strong>{{ held.spell }}</strong>
                <span class="play-held-die" :title="`The locked d${held.size}`">🔒 {{ held.value }}<small>d{{ held.size }}</small></span>
              </span>
              <span class="small muted">
                A hit with a roll over {{ held.value }} breaks it. Any other hit takes 1 off<template v-if="held.value === 1">
                  (it's at 1, so it stays)</template>.
              </span>
              <button type="button" class="small" @click="letGo(held)">Let go</button>
            </li>
          </ul>
          <p class="muted small">
            The die stays locked every turn while you hold the spell. Let go whenever you like: the die is free again
            from your next turn.
          </p>
        </div>
      </div>
      <ul v-if="sheet.spells.length" class="play-spells">
        <InfoTip
          v-for="spell in sheet.spells"
          :key="spell.name"
          as="li"
          class="tile crystal-tile"
          :class="spellEdge(spell)"
        >
          {{ spell.name }}
          <template #tip>
            <p class="tip-title">{{ spell.name }}</p>
            <p class="tip-muted">{{ spell.group }}</p>
            <p>{{ spell.description }}</p>
            <p class="tip-muted">Needs {{ describeNeeds(spell) }}</p>
            <p class="tip-muted">Casting: {{ describeCasting(spell) }}</p>
            <p v-if="missingNeeds(spell, sheet).length" class="tip-missing">
              Missing: {{ missingNeeds(spell, sheet).join(', ') }}
            </p>
          </template>
        </InfoTip>
      </ul>
      <p v-if="sheet.spells.length" class="muted small">
        Hover a spell for what it does. Cast them under ✨ Magic, once your charge is high enough.
      </p>
    </div>

    <!-- Checks: d20, equal to or under the number passes -->
    <div class="panel stack">
      <div class="panel-head">
        <h2>Checks</h2>
        <span class="muted small">Roll a d20: equal to or under the number passes. Stats are at the top.</span>
      </div>
      <p v-if="checkGroups.length === 0" class="muted small">No proficiencies above 0.</p>
      <div v-else ref="checksEl" class="summary-groups" :style="{ '--columns': checkColumnCount }">
        <div v-for="(column, i) in checkColumns" :key="i" class="summary-column">
          <section v-for="group in column" :key="group.name" class="summary-group">
            <h3>{{ group.name }}</h3>
            <ul>
              <InfoTip v-for="p in group.items" :key="p.name" as="li" class="mini-proficiency">
                <span>{{ p.name }}</span>
                <strong :class="`tier-${tier(p)}`">{{ value(p) }}</strong>
                <template #tip>
                  <p class="tip-title">{{ p.name }}</p>
                  <p class="tip-muted">{{ p.covers }}</p>
                  <SourceList :lines="sheet.sources[p.name]" :total="value(p)" />
                </template>
              </InfoTip>
            </ul>
          </section>
        </div>
      </div>
    </div>

    <!-- Picking dice: for an ability that can be paid for in more than one way -->
    <dialog
      ref="pickDialog"
      class="panel play-pick"
      aria-labelledby="play-pick-title"
      @close="onPickClosed"
      @click="onDialogClick"
    >
      <div v-if="pickFor" class="play-pick-box">
        <h2 id="play-pick-title">
          {{ pickFor.ability.name }}: {{ pickFor.ability.spell ? 'which die to lock?' : 'which dice?' }}
        </h2>
        <p v-if="pickFor.ability.spell" class="muted small">
          {{ rollText(pickFor.ability) }}. The die keeps its number while you hold the spell: a hit with a higher roll
          breaks it.
        </p>
        <p v-else class="muted small">
          {{ rollText(pickFor.ability) }} · {{ pickFor.ability.source }}. The cheapest way is first.
        </p>
        <ul class="play-pick-options">
          <li v-for="(option, n) in pickFor.options" :key="n">
            <button
              type="button"
              class="play-pick-option"
              :autofocus="n === 0"
              @click="pick(option)"
              @pointerenter="hoveredDice = option"
              @pointerleave="hoveredDice = null"
              @focus="hoveredDice = option"
              @blur="hoveredDice = null"
            >
              <span class="play-pick-dice">
                <template v-for="(i, k) in option" :key="i">
                  <span v-if="k > 0" class="play-pick-plus" aria-hidden="true">+</span>
                  <span class="die-face" :class="{ bonus: rolled[i]?.bonus }">
                    {{ rolled[i]?.value }}<small>d{{ rolled[i]?.size }}</small>
                  </span>
                </template>
                <span v-if="option.length > 1" class="play-pick-total">= {{ totalOf(option) }}</span>
              </span>
              <span class="play-pick-keeps">Keeps {{ keepsText(option) }}</span>
            </button>
          </li>
        </ul>
        <div class="play-pick-foot">
          <button type="button" @click="closePick">Cancel</button>
        </div>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
/* Kept in this file, so the draft comes out in one piece. */

/* The bar on top: stays in view while scrolling, except on a phone, where it would take up a third of the screen */
.play-bar {
  position: sticky;
  top: 0.4rem;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.8rem 1rem;
}

@media (max-width: 699px) {
  .play-bar {
    position: relative;
    top: auto;
  }
}

/* With this fourth tab, narrower tab buttons on a phone so they all fit (here, so it goes with the draft) */
@media (max-width: 480px) {
  /* nav.tabs: one step more specific than style.css's .tabs button, which loads after this */
  :global(nav.tabs button) {
    padding: 0.5rem 0.7rem;
  }
}

.play-bar-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding-right: 2.2rem;
}

.play-title {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
}

.play-title h2 {
  margin: 0;
}

.play-vitals {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 1.4rem;
}

.play-health,
.play-movement-now {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.play-health strong,
.play-movement-now strong {
  font-family: Georgia, 'Palatino Linotype', serif;
  font-size: 1.5rem;
  min-width: 2ch;
  text-align: right;
}

.play-health button {
  min-width: 2rem;
}

.play-health.low strong {
  color: var(--warn);
}

.play-health.zero strong {
  color: var(--bad);
}

/* Severe wounds not all kept closed yet this turn */
.play-movement-now strong.open {
  color: var(--warn);
}

/* Fighting, back up, down, incapacitated or dead */
.play-state {
  padding: 0.1rem 0.55rem;
  border: 1px solid var(--parchment-edge);
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
}

.play-state.is-up {
  border-color: rgba(63, 138, 58, 0.55);
  background: #eef6e6;
  color: #2f6b2a;
}

.play-state.is-down {
  border-color: var(--gold);
  background: #fbf0d8;
  color: var(--warn);
}

.play-state.is-incapacitated,
.play-state.is-dead {
  border-color: var(--bad);
  background: var(--bad);
  color: #fff;
}

/* Needs doing now: the Constitution check */
button.play-alert {
  border-color: var(--bad);
  background: var(--bad);
  color: #fff;
  font-weight: 600;
}

button.play-alert:hover,
button.play-alert:focus-visible {
  background: #a8281d;
}

.play-dice-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem 0.9rem;
}

.play-dice-row .die-face {
  cursor: pointer;
}

/* Green: the dice the hovered ability will take. Orange: dice it could take, when there's a choice. */
.play-dice-row .die-face.planned {
  outline: 3px solid #3f8a3a;
  outline-offset: 2px;
}

.play-dice-row .die-face.possible {
  outline: 3px solid #e07b1a;
  outline-offset: 2px;
}

.play-left {
  font-weight: 600;
  color: var(--ink);
}

.play-left.none {
  color: var(--bad);
}

.play-turn-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--line);
}

.play-log {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem 0.7rem;
}

.play-log-entry {
  font-weight: 600;
}

/* Abilities: actions on the left, reactions on the right */

.play-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 0.6rem 1.2rem;
}

.play-column-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 0.3rem 0 0.45rem;
}

.play-ready-count {
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  font-size: 0.8rem;
  font-weight: 600;
  color: #2f6b2a;
}

.play-abilities {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

/* One line each: name and what it needs. The rest is in the hover tip. */
.play-ability {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.3rem 0.6rem 0.3rem 0.65rem;
  text-align: left;
  border: 1px solid rgba(92, 64, 34, 0.35);
  border-left: 5px solid var(--parchment-edge);
  border-radius: 6px;
  background: rgba(255, 251, 242, 0.7);
  color: var(--parchment-ink);
  transition:
    transform 0.08s,
    box-shadow 0.12s;
}

.play-ability:disabled {
  opacity: 1;
  cursor: default;
}

.play-ability-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6rem;
}

.play-ability-head strong {
  font-family: Georgia, 'Palatino Linotype', serif;
  font-size: 0.98rem;
}

.play-roll {
  white-space: nowrap;
  font-size: 0.85rem;
}

/* In the hover tip: whether you can use it now, and why not */
.play-tip-status {
  font-weight: 600;
}

.play-tip-status.is-ready,
.play-tip-status.is-done {
  color: #9fd68f;
}

.play-tip-status.is-short,
.play-tip-status.is-used,
.play-tip-status.is-cant {
  color: #f0a08f;
}

.play-tip-status.is-their-roll {
  color: #e8c36a;
}

.play-tip-status.is-undecided,
.play-tip-status.is-not-rolled {
  color: var(--muted);
  font-weight: normal;
  font-style: italic;
}

/* You can pay for it now: green, and lifts when hovered */
.play-ability.is-ready {
  border-color: rgba(63, 138, 58, 0.55);
  border-left-color: #3f8a3a;
  background: linear-gradient(#f6fbef, #e6f2da);
  box-shadow: 0 2px 6px rgba(40, 80, 30, 0.2);
}

button.play-ability.is-ready:hover,
button.play-ability.is-ready:focus-visible {
  border-color: #3f8a3a;
  transform: translateY(-1px);
  box-shadow: 0 4px 10px rgba(40, 80, 30, 0.3);
}

button.play-ability.is-ready:active {
  transform: translateY(0);
}

/* Move: the card isn't clicked itself; each die is a button */
.play-move-dice {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.25rem;
}

.play-move-dice button {
  min-width: 2.6rem;
  font-weight: 600;
  border-color: rgba(63, 138, 58, 0.6);
  background: #fbfef7;
  color: #2f6b2a;
}

.play-move-dice button:hover,
.play-move-dice button:focus-visible {
  border-color: #3f8a3a;
  background: #eaf5df;
}

/* Can't pay for it, used up this turn, or can't use it at all: greyed */
.play-ability.is-short,
.play-ability.is-used,
.play-ability.is-cant {
  opacity: 0.55;
  filter: grayscale(0.8);
}

/* Done for this turn, as it should be: a severe wound kept closed */
.play-ability.is-done {
  border-left-color: #3f8a3a;
  opacity: 0.7;
}

/* Waiting for their roll */
.play-ability.is-their-roll {
  border-left-color: var(--gold);
}

/* Not decided yet in the rules */
.play-ability.is-undecided {
  border-style: dashed;
  border-left-style: solid;
  opacity: 0.7;
}

/* Movement and spells */

.play-pair {
  align-items: start;
}

.play-movement-sum {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.play-movement-total {
  border-color: #3f8a3a;
  background: #eef6e6;
}

.play-subhead {
  margin: 0.2rem 0 0;
  font-size: 0.88rem;
}

.play-chips {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.play-notes {
  margin: 0;
  padding-left: 1.1rem;
}

.play-spells {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.tip-missing {
  color: #f08a78;
}

/* Health */

.play-wound-stat {
  border-color: var(--bad);
}

.play-wound-stat > strong {
  color: var(--bad);
}

.play-state-text {
  margin: 0;
}

.play-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.8rem;
}

.play-form label {
  white-space: nowrap;
}

.play-preview {
  margin: 0;
  color: var(--parchment-muted);
}

.play-check {
  margin: 0;
}

.play-check.passed {
  color: #2f6b2a;
}

.play-check.failed {
  color: var(--bad);
}

.play-wounds {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.play-wounds li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.8rem;
}

.play-wounds li > button {
  margin-left: auto;
}

.play-ok {
  color: #2f6b2a;
  font-weight: 600;
}

.play-todo {
  color: var(--warn);
  font-weight: 600;
}

.play-muted {
  color: var(--parchment-muted);
  font-style: italic;
}

.play-danger {
  padding: 0.55rem 0.75rem;
  border: 1px solid rgba(143, 29, 20, 0.45);
  border-left: 5px solid var(--bad);
  border-radius: 6px;
  background: rgba(143, 29, 20, 0.07);
}

.play-danger p {
  margin: 0;
}

.play-health-foot {
  gap: 0.5rem;
}

.play-log-note {
  font-weight: normal;
}

/* The dialog for picking dice. Fixed, as .panel's position: relative would otherwise pin it to the top of the page. */
.play-pick {
  position: fixed;
  width: min(26rem, calc(100vw - 2rem));
  max-height: calc(100vh - 2rem);
  padding: 0;
  overflow: auto;
}

.play-pick::backdrop {
  background: rgba(10, 7, 4, 0.6);
}

.play-pick-box {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 1rem 1.1rem;
}

.play-pick-box h2 {
  margin: 0;
}

.play-pick-box p {
  margin: 0;
}

.play-pick-options {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.play-pick-option {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem 1rem;
  padding: 0.5rem 0.7rem;
  text-align: left;
  border: 1px solid rgba(63, 138, 58, 0.55);
  border-left: 5px solid #3f8a3a;
  border-radius: 6px;
  background: linear-gradient(#f6fbef, #e6f2da);
  color: var(--parchment-ink);
}

.play-pick-option:hover,
.play-pick-option:focus-visible {
  border-color: #3f8a3a;
  background: linear-gradient(#eef8e3, #d9ecc8);
}

.play-pick-dice {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.play-pick-dice .die-face {
  min-width: 2.4rem;
  height: 2.4rem;
  font-size: 1.15rem;
}

.play-pick-plus,
.play-pick-total {
  font-weight: 600;
}

.play-pick-keeps {
  font-size: 0.85rem;
  color: var(--parchment-muted);
}

.play-pick-foot {
  display: flex;
  justify-content: flex-end;
}

/* Magic: the charge diamond in the bar, locked dice, the charge cards and the Magic panel */

.play-charge {
  margin-left: auto;
}

/* Locked for a held spell: not spent this turn, but not yours to spend either */
.play-dice-row .die-face.locked {
  position: relative;
  opacity: 1;
  text-decoration: none;
  cursor: help;
  border-color: var(--mixed-magic);
  background: #ece6f6;
  color: #3b2f5c;
}

.play-lock {
  position: absolute;
  top: -0.55rem;
  right: -0.5rem;
  font-size: 0.8rem;
}

.play-charge-card.green {
  border-left-color: var(--green-magic);
}

.play-charge-card.blue {
  border-left-color: var(--blue-magic);
}

.play-charge-card.yellow {
  border-left-color: var(--yellow-magic);
}

.play-charge-card.black {
  border-left-color: #2c2631;
}

.play-unlocks {
  margin: 0;
}

.play-drop {
  align-items: center;
  flex-wrap: wrap;
  margin: 0.35rem 0;
}

.play-magic {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.8rem 1.6rem;
}

.play-magic-charge {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
}

.play-magic-held {
  flex: 1 1 260px;
}

.play-held-die {
  display: inline-flex;
  align-items: baseline;
  gap: 0.1rem;
  margin-left: 0.4rem;
  padding: 0.05rem 0.4rem;
  border: 2px solid var(--mixed-magic);
  border-radius: 6px;
  background: #ece6f6;
  color: #3b2f5c;
  font-weight: 700;
}

.play-held-die small {
  font-size: 0.65rem;
  font-weight: normal;
}
</style>
