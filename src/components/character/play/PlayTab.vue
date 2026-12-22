<script setup lang="ts">
// Draft: everything needed at the table during a fight, on one page.
// Kept apart from the rest on purpose, styles included, so it's easy to change or take out:
// to remove it, delete this file, logic/character/playState.ts and the lines marked "Play tab (draft)" in CharacterSheet.vue.
// (logic/character/wounds.ts and logic/character/magic.ts are the health, wounds and casting rules: they can stay.)
// This turn, and everything that happens to the character in it, is in logic/character/play.ts: the GM can change it too.
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import InfoTip from '@/components/shared/InfoTip.vue'
import MagicDiamond from '@/components/character/MagicDiamond.vue'
import SourceList from '@/components/shared/SourceList.vue'
import KitPicker from '@/components/character/KitPicker.vue'
import IncomingAttacks from './IncomingAttacks.vue'
import SavingThrow from '@/components/shared/SavingThrow.vue'
import { MAGIC_VALUES, magicOf, spellColor } from '@/data/magic'
import { PROFICIENCY_GROUPS } from '@/data/proficiencies'
import { INCAPACITATED_OVER, KILLING_BLOW_FROM } from '@/data/rules'
import { idFromName } from '@/data/ids'
import { describeCasting, describeNeeds, missingNeeds, saveModifier, signed, spellEdge } from '@/data/spells'
import { ammoOf, findCard, isUnarmed, nextUnlock, unlockedActions } from '@/data/weapons'
import { equippedCards, withLevels } from '@/logic/character/character'
import { countOf, kitsOf, takeThing, usedKits } from '@/logic/character/inventory'
import { changeCharacter } from '@/logic/character/storage'
import { balanceColumns, useColumnCount } from '@/logic/shared/columns'
import { describeDice, describeRoll } from '@/logic/character/dice'
import { addCharge, concentrationHit, type HeldSpell } from '@/logic/character/magic'
import { payOptions, shortText, targetOf, unspentOf } from '@/logic/character/paying'
import {
  adjustHealth,
  aimedText,
  backUpHealth,
  CHECK,
  closingName,
  combatOver,
  constitutionCheck,
  fullHealth,
  healBy,
  heldName,
  hitsMore,
  isClosed,
  killingBlow,
  log,
  openDamage,
  openWounds,
  outcomeText,
  playShown,
  record,
  removeSevere,
  snap,
  STATE_LABELS,
  stopsAttack,
  strikeText,
  syncLockedDice,
  takeAttack,
  takeHealing,
  usePlay,
  type Strike,
  type TurnEntry,
} from '@/logic/character/play'
import { useWeaponState, type WeaponState } from '@/logic/character/playState'
import {
  aim,
  attacksOn,
  fightOf,
  mustWait,
  othersOf,
  passTurn,
  rollTurn,
  stopAttack,
  takeBack,
  treat,
  type Attack,
  type PartyFighter,
} from '@/logic/lobby/lobby'
import {
  describeCheck,
  hitOutcome,
  bleedingOut,
  inDanger,
  rollCheck,
  stateOf,
  type SevereWound,
} from '@/logic/character/wounds'

import type {
  ActionType,
  Character,
  CharacterSheet,
  EntryId,
  Item,
  MagicColor,
  MagicName,
  Proficiency,
  RollRequirement,
  Spell,
} from '@/types'

const props = defineProps<{ character: Character; sheet: CharacterSheet }>()

// ---------- Health, magic and this turn: in logic/character/play, rules in logic/character/wounds and magic ----------

const play = usePlay(props.character.id, props.sheet.health)
const { condition, magic, turn } = play

/** This turn's dice. The same as on the Equipment tab: a die spent here is spent there too. */
const rolled = computed(() => turn.rolled)
const opponentRoll = computed(() => turn.theirRoll)
const turnLog = computed(() => turn.log)

function roll() {
  rollTurn(props.character, props.sheet)
}
/** The GM's fight they're in: the GM starts each turn, and the dice are rolled once in it. */
const fight = computed(() => fightOf(props.character.id))
const mustRoll = computed(() => fight.value !== null && turn.rolled.length === 0 && state.value !== 'dead')

/** Who has the initiative, and what that means for this character. Null: not in the GM's fight, or not able to act. */
const initiative = computed<{ text: string; tone: 'ours' | 'theirs' | 'counter' } | null>(() => {
  const now = fight.value
  if (!now || state.value === 'incapacitated' || state.value === 'dead') return null
  if (now.over) return { text: 'Both sides are done', tone: 'theirs' }
  if (now.initiative.side === 'players')
    return passed.value ? { text: 'You passed', tone: 'theirs' } : { text: 'Your side has the initiative', tone: 'ours' }
  if (turn.mayCounter) return { text: 'You can attack back, with one action', tone: 'counter' }
  return { text: 'The enemies have the initiative', tone: 'theirs' }
})
const passed = computed(() => turn.passedAt !== null && turn.passedAt === fight.value?.initiative.nth)
/** The enemies have the initiative: only reactions, until it moves or there's an attack to answer. */
const waits = computed(() => mustWait(play))

// While this tab is on screen, an enemy's attack shows here instead of above it (components/lobby/PlayerLobbyBar).
playShown.id = props.character.id
onActivated(() => (playShown.id = props.character.id))
const notShown = () => {
  if (playShown.id === props.character.id) playShown.id = null
}
onDeactivated(notShown)
onBeforeUnmount(notShown)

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
const backUpWith = computed(() => backUpHealth(props.sheet))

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
  /** Aimed at someone: it deals damage, has to be resisted, or does something to them, like Hook. */
  aimed?: boolean
  /** What it uses up from the inventory, e.g. an arrow. */
  ammo?: { item: Item; count: number }
  /** Why it can't be used at all, e.g. a spell you no longer have the magic for. */
  cant?: string
  /** The roll has to be hit exactly: more doesn't count (a dodge). */
  exact?: boolean
  /** Keeping this severe wound closed. */
  wound?: SevereWound
  /** Charging this colour: like Move, any die will do. */
  charge?: MagicColor
  /** Casting this spell, with charge. A concentration spell also locks a die. */
  spell?: Spell
  /** Treating this character's wound: someone else in the lobby. */
  patient?: PartyFighter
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
const isMedicine = (key: string) => key === RECOVER.key || key.startsWith(TREAT.key)

/** In a lobby: one for each of the others with a wound, to pick whose to treat. */
const treatAbilities = computed<Ability[]>(() => {
  const others = othersOf(props.character.id)
  if (!others) return [TREAT]
  const wounded = others.filter((other) => other.state === 'down' || other.state === 'incapacitated')
  if (wounded.length === 0) return [{ ...TREAT, cant: 'Nobody else is down' }]
  return wounded.map((patient) => ({
    ...TREAT,
    key: `${TREAT.key}/${patient.characterId}`,
    name: `Treat ${patient.name}: wound ${patient.wound}`,
    patient,
  }))
})

/** Each severe wound: every turn, its own dice adding up to at least its severity, or it deals damage. */
const woundAbilities = computed(() =>
  condition.severe.map(
    (wound): Ability => ({
      key: `wound/${wound.id}`,
      name: closingName(condition, wound),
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

/** The trait that makes drawing a sheathed weapon free: it had this name when it got its id. */
const QUICK_DRAW = idFromName('traits', 'Quick Draw')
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
  log(turn, { key: `weapon/${to}`, name, dice: [], ability: false, weaponBefore })
}

/** Only the actions your proficiency unlocks (Rules/Equipment/Weapons#Unlocking actions), each with its damage. */
const cardAbilities = computed<Ability[]>(() =>
  cards.value.flatMap(({ card, level }) => {
    const item = ammoOf(card)
    return unlockedActions(card, level).map((action) => ({
      key: `${card.id}/${action.name}`,
      name: action.name,
      type: action.type,
      source: card.name,
      roll: action.roll,
      perTurn: action.perTurn,
      effect: action.effect,
      damage: action.damage ?? undefined,
      ammo: item && action.ammo > 0 ? { item, count: action.ammo } : undefined,
      aimed: action.damage !== null || (action.type === 'action' && /\b(they|them|their)\b/i.test(action.effect)),
    }))
  }),
)

const howMany = (item: Item) => countOf(props.character, { kind: 'items', id: item.id })
/** "Needs 2 × Arrow: you have 1", or null when they have enough. */
function shortOf({ ammo }: Ability): string | null {
  if (!ammo) return null
  const have = howMany(ammo.item)
  return have < ammo.count ? `Needs ${ammo.count} × ${ammo.item.name}: you have ${have}` : null
}

/** Under the abilities: how much of each card is unlocked, what's next, and how many arrows are left. */
const cardNotes = computed(() =>
  cards.value.map(({ card, level }) => {
    if (level === 0) return `${card.proficiency} 0: you can't use your ${card.name} yet.`
    const next = nextUnlock(card, level)
    const ammo = ammoOf(card)
    return [
      `${card.name}: ${unlockedActions(card, level).length} of ${card.actions.length} actions at ${card.proficiency} ${level}.`,
      next ? `Next: ${next.name}, at ${next.unlock}.` : '',
      ammo ? `${howMany(ammo)} × ${ammo.name} left.` : '',
    ].filter(Boolean).join(' ')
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

/** Casting each spell you hold: with charge, each once per turn. */
const spellAbilities = computed(() =>
  props.sheet.spells.map((spell): Ability => {
    const missing = missingNeeds(spell, props.sheet)
    return {
      key: `spell/${spell.id}`,
      name: spell.name,
      type: 'action',
      source: spell.group,
      perTurn: 1,
      effect: spell.description,
      damage: spell.damage ?? undefined,
      aimed: spell.damage !== null || spell.save !== null,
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
    abilities: [
      ...cardAbilities.value.filter((a) => a.type === 'action'),
      MOVE,
      ...treatAbilities.value,
      ...weaponAbilities.value,
    ],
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
    hint: 'Charging up, and casting spells',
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

const unspent = computed(() => unspentOf(turn.rolled))
const rollTarget = (roll: RollRequirement) => targetOf(roll, turn.theirRoll)
const isDue = (wound: SevereWound) => turn.dueIds.includes(wound.id)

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
  if (ability.wound && turn.rolled.length && isClosed(turn, ability.wound)) {
    return { kind: 'done', text: state.value === 'incapacitated' ? 'Closed by itself' : 'Closed for this turn' }
  }
  const blocked = blockedBy(ability)
  if (blocked) return { kind: 'cant', text: blocked }
  if (waits.value && ability.type === 'action') return { kind: 'cant', text: 'The enemies have the initiative' }
  if (isMedicine(ability.key) && medicine.value <= 0) return { kind: 'cant', text: "Medicine 0: you can't" }
  // A severe wound you got this turn: it starts next turn.
  if (ability.wound && turn.rolled.length && !isDue(ability.wound)) return { kind: 'used', text: 'Starts next turn' }
  // Charging: any die will do, like Move, until that colour is full.
  if (ability.charge) {
    if (turn.rolled.length === 0) return { kind: 'not-rolled' }
    if (magic.charge[ability.charge] >= chargeMax(ability.charge)) return { kind: 'used', text: 'Full' }
    if (unspent.value.length === 0) return { kind: 'short', text: 'No dice left' }
    const each = unspent.value.map((die) => [die.index])
    return { kind: 'ready', options: each, usable: each.flat(), left: null }
  }
  if (ability.spell) return castStatus(ability.spell)
  // Move: any die will do, and you pick which (see the Move card).
  if (ability.key === MOVE.key) {
    if (turn.rolled.length === 0) return { kind: 'not-rolled' }
    if (unspent.value.length === 0) return { kind: 'short', text: 'No dice left' }
    const each = unspent.value.map((die) => [die.index])
    return { kind: 'ready', options: each, usable: each.flat(), left: null }
  }
  if (!ability.roll) return { kind: 'undecided' }
  if (turn.rolled.length === 0) return { kind: 'not-rolled' }
  const left = ability.perTurn === 'unlimited' ? null : ability.perTurn - (turn.uses[ability.key] ?? 0)
  if (left !== null && left <= 0) {
    return ability.wound
      ? { kind: 'done', text: 'Closed for this turn' }
      : { kind: 'used', text: `Used ${ability.perTurn}× this turn` }
  }
  const lacks = shortOf(ability)
  if (lacks) return { kind: 'cant', text: lacks }
  const target = rollTarget(ability.roll)
  if (target === null) return { kind: 'their-roll' }
  const { options, usable } = payOptions(unspent.value, ability.roll, target, ability.exact)
  if (options.length === 0) return { kind: 'short', text: shortText(ability.roll, target, ability.exact ?? false) }
  return { kind: 'ready', options, usable, left }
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

const readyCount = (abilities: Ability[]) => abilities.filter((a) => status(a).kind === 'ready').length

function diceText(indices: number[]): string {
  return indices.map((i) => turn.rolled[i]?.value ?? '?').join(' + ')
}

function statusText(ability: Ability): string {
  const s = status(ability)
  switch (s.kind) {
    case 'ready': {
      if (ability.key === MOVE.key || ability.charge) return 'Pick a die to add'
      if (ability.spell) {
        const uses = `Uses ${ability.spell.cost} ${spellColor(ability.spell)} charge`
        if (!ability.spell.concentration) return uses
        return s.options.length === 1 ? `${uses}, and locks your ${diceText(s.options[0])}` : `${uses}, and locks a die you pick`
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
    return `✨ ${ability.spell.cost} ${spellColor(ability.spell)}${ability.spell.concentration ? ' 🔒' : ''}`
  }
  if (!ability.roll) return '🎲 ?'
  if (ability.roll.dice === 'single' && ability.roll.min === 1) return '🎲 any die'
  const icon = ability.roll.dice === 'single' ? '🎲' : '🎲🎲'
  const text = ability.exact ? `${icon} exactly their roll` : describeRoll(ability.roll)
  const target = rollTarget(ability.roll)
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

function spend(ability: Ability, dice: number[]) {
  const before = snap(condition)
  const magicBefore = snap(magic)
  const roll = totalOf(dice)
  for (const i of dice) {
    const die = turn.rolled[i]
    if (die) die.spent = true
  }
  turn.uses = { ...turn.uses, [ability.key]: (turn.uses[ability.key] ?? 0) + 1 }
  const entry: Omit<TurnEntry, 'id'> = { key: ability.key, name: ability.name, dice, ability: true }
  if (ability.type === 'action') {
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
    entry.note = cast(ability.spell, dice[0])
  }
  if (ability.aimed) {
    entry.strike = ability.spell ? strikeOf(ability.spell) : { roll, damage: ability.damage ?? null, save: null }
    entry.note ??= strikeText(entry.strike)
    entry.aiming = enemies.value.length > 0
    entry.several = hitsMore(ability.effect)
  }
  if (ability.ammo) {
    const { item, count } = ability.ammo
    entry.usedUp = { id: item.id, count }
    changeCharacter(props.character.id, (character) => takeThing(character, { kind: 'items', id: item.id }, count))
  }
  if (ability.weapon) {
    entry.weaponBefore = weaponState.value
    weaponState.value = ability.weapon
  }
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
}

// ---------- In the GM's fight: aiming at an enemy, and stopping their attacks ----------

/** The enemies to aim at: the ones standing first, then the ones that are down. */
const enemies = computed(() => {
  const there = fight.value?.enemies.filter((enemy) => enemy.state !== 'dead') ?? []
  return [...there.filter((enemy) => enemy.state === 'up'), ...there.filter((enemy) => enemy.state !== 'up')]
})
/** What's still to be aimed: an enemy each, or more for something that hits several. */
const toAim = computed(() => turn.log.filter((entry) => entry.aiming && entry.strike))

/** The enemies' attacks not answered yet. */
const attacks = computed(() => attacksOn(props.character.id))
/** The one a reaction is picked for. Null: the first. */
const answering = ref<string | null>(null)

/** The reactions that can stop an attack, with the dice left: for the buttons next to it. */
function defencesFor(attack: Attack): { key: string; name: string; use: () => void }[] {
  if (state.value !== 'up') return []
  return [...cardAbilities.value, DODGE].filter(stopsAttack).flatMap((ability) => {
    const used = ability.perTurn !== 'unlimited' && (turn.uses[ability.key] ?? 0) >= ability.perTurn
    const target = ability.roll && targetOf(ability.roll, attack.roll)
    if (used || !ability.roll || !target || shortOf(ability)) return []
    const { options } = payOptions(unspent.value, ability.roll, target, ability.exact)
    if (options.length === 0) return []
    const cost = options.length === 1 ? diceText(options[0]) : `${options.length} ways`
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
  // Opened once its contents are drawn, so the first way to pay gets the focus.
  void nextTick(() => {
    if (pickFor.value && !pickDialog.value?.open) pickDialog.value?.showModal()
  })
}

/** What it takes to resist a spell: "Dexterity save −6: passes on a d20 of their Dexterity + 6 or lower". */
function saveText(spell: Spell): string {
  const save = strikeOf(spell).save
  if (!save) return ''
  const { stat, modifier, half } = save
  const upTo = modifier === 0 ? '' : modifier < 0 ? ` + ${-modifier}` : ` − ${modifier}`
  return `${stat} save ${signed(modifier)}: passes on a d20 of their ${stat}${upTo} or lower${half ? ', for half the damage' : ''}`
}

function closePick() {
  pickDialog.value?.close()
  pickFor.value = null
  hoveredDice.value = null
  answering.value = null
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

const totalOf = (option: number[]) => option.reduce((sum, i) => sum + (turn.rolled[i]?.value ?? 0), 0)

/** Spends one die on moving further. */
function moveWith(index: number) {
  if (turn.rolled[index]?.spent !== false) return
  hoveredDice.value = null
  spend(MOVE, [index])
}

/** Movement this turn: your species' movement, plus every die spent on Move. Undo takes a die back off. */
const movementFromDice = computed(() =>
  turnLog.value
    .filter((entry) => entry.key === MOVE.key)
    .flatMap((entry) => entry.dice)
    .reduce((sum, i) => sum + (turn.rolled[i]?.value ?? 0), 0),
)
const movementNow = computed(() => props.sheet.movement + movementFromDice.value)

/**
 * Takes back the last thing this turn: an ability's dice and use, and any change to health and wounds. Also what it did
 * to someone else in the lobby.
 */
const undo = () => takeBack(play)

function onTheirRoll(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  turn.theirRoll = Number.isFinite(value) && value > 0 ? value : null
}

// ---------- Health: hits, wounds, recovering ----------

const healthLow = computed(() => condition.health <= Math.ceil(props.sheet.health / 4))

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
      return `Only Move and 🩹 Wounds work. Heal the wound to 0 to get back up, with ${backUpText.value}.`
    case 'incapacitated':
      return "You're out for the rest of the combat. Your dice keep severe wounds closed by themselves."
    case 'dead':
      return 'A mistake? Undo it below.'
  }
})

/** Under the wound: what it means. */
const woundStatText = computed(() => {
  if (state.value !== 'incapacitated') return `incapacitated above ${INCAPACITATED_OVER}`
  return danger.value ? `${KILLING_BLOW_FROM} or more: in danger` : 'out of danger'
})

/** The last thing that changed health or wounds: what the Undo button under Health takes back. */
const lastChange = computed(() => {
  const last = turnLog.value.at(-1)
  return last?.before ? last : null
})

/** The damage typed in under Health, and what the hit would do. */
const hitDamage = ref<number | null>(null)
const hitPreview = computed(() =>
  hitDamage.value && state.value !== 'dead' ? hitOutcome(condition, hitDamage.value, turn.theirRoll ?? 0) : null,
)

function numberFrom(event: Event): number | null {
  const value = Number((event.target as HTMLInputElement).value)
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : null
}

function onTakeHit() {
  if (!hitDamage.value) return
  takeAttack(play, hitDamage.value, turn.theirRoll ?? 0)
  hitDamage.value = null
}

/** Someone else passed a Medicine check on you. */
const treatedAmount = ref<number | null>(null)

function onTreatedBy() {
  if (!treatedAmount.value || !isDown.value) return
  takeHealing(play, props.sheet, treatedAmount.value)
  treatedAmount.value = null
}

/** The medical kit for the next Medicine check, which uses it up: the weakest one, until you pick another or none. */
const kits = computed(() => kitsOf(props.character))
const pickedKit = ref<EntryId<'items'> | null>()
const kit = computed(() => {
  if (pickedKit.value === null) return null
  return (kits.value.find((stack) => stack.kit.id === pickedKit.value) ?? kits.value[0])?.kit ?? null
})
const kitId = computed({ get: () => kit.value?.id ?? null, set: (id) => (pickedKit.value = id) })

/** "Medicine 2: a d20 of 5 or lower passes" */
const medicineText = computed(() =>
  medicine.value === 0
    ? "Medicine 0: you can't treat wounds"
    : `Medicine ${medicine.value}: a d20 of ${medicine.value + (kit.value?.medicine ?? 0)} or lower passes`,
)

/** The last Recover or Treat this turn, to show how its check went. */
const lastMedicine = computed(() => lastEntry((entry) => isMedicine(entry.key)))

/** The latest entry this turn that matches. */
function lastEntry(matches: (entry: TurnEntry) => boolean): TurnEntry | null {
  return [...turnLog.value].reverse().find(matches) ?? null
}

// Severe wounds: when a turn ends, each one deals damage unless it was kept closed with dice (logic/character/play).

/** The ones that deal damage when this turn ends unless they're kept closed: the ones you had when it started. */
const dueWounds = computed(() =>
  turn.rolled.length ? condition.severe.filter((wound) => isDue(wound)) : [],
)
const closedCount = computed(() => dueWounds.value.filter((wound) => isClosed(turn, wound)).length)
const open = computed(() => (turn.rolled.length ? openWounds(play) : []))

/** How a severe wound is doing this turn, under Health. */
function woundStatus(wound: SevereWound): { text: string; tone: 'ok' | 'todo' | 'muted' } {
  if (isClosed(turn, wound)) return { text: 'Closed this turn', tone: 'ok' }
  if (!isDue(wound)) return { text: 'Starts next turn', tone: 'muted' }
  return { text: `Open: ${wound.severity} damage when this turn ends`, tone: 'todo' }
}

/**
 * A wound over 20 and actively hurting: a Constitution check every turn, or you die. Not rolled yet when the turn ends:
 * it's rolled then. It can also be rolled by hand when it isn't due, e.g. when "hurting" was ticked late.
 */
const lastSave = computed(() => lastEntry((entry) => entry.key === CHECK))
const canSave = computed(() => bleedingOut(condition) && condition.hurting && (turn.saveDue || !lastSave.value))
const needsSave = computed(() => canSave.value && turn.saveDue)

const rollSave = () => constitutionCheck(play, props.sheet)

const isFull = computed(() => state.value === 'up' && condition.health === props.sheet.health)

// ---------- Magic: charging, casting and concentration ----------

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

/** "Spend this 4: blue 3 → 6, 1 lost" */
function chargeTitle(color: MagicColor, value: number): string {
  const have = magic.charge[color]
  const { to, lost } = addCharge(have, value, chargeMax(color))
  return `Spend this ${value}: ${color} ${have} → ${to}${lost ? `, ${lost} lost` : ''}`
}

/** What casting it does to a target: the charge it uses is its roll. */
function strikeOf(spell: Spell): Strike {
  const { cost, damage, save } = spell
  return { roll: cost, damage, save: save && { stat: save.stat, modifier: saveModifier(spell, save), half: save.half } }
}

/** Casting: it takes its cost in charge. A concentration spell also locks a die: `lock`, by its place in the roll. */
function cast(spell: Spell, lock: number | undefined): string {
  const color = spellColor(spell)
  magic.charge[color] -= spell.cost
  const parts = [`${spell.cost} ${color} charge`]
  if (spell.damage !== null) parts.push(`${spell.damage} damage`)
  const die = lock === undefined ? undefined : turn.rolled[lock]
  if (spell.concentration && die && lock !== undefined) {
    const id = Math.max(0, ...magic.held.map((held) => held.id)) + 1
    magic.held.push({ id, spell: spell.id, value: die.value, size: die.size, dieIndex: lock })
    parts.push(`held with a ${die.value}`)
    syncLockedDice(magic, turn.rolled)
  }
  return parts.join(', ')
}

/** What the die is locked for. */
function lockedFor(dieIndex: number): string {
  const held = magic.held.find((h) => h.dieIndex === dieIndex)
  return held ? heldName(held) : 'a spell'
}

/** What the hit typed in under Health would do to the held spells. */
const concentrationPreview = computed(() => {
  if (!hitPreview.value || magic.held.length === 0) return ''
  const theirRoll = turn.theirRoll ?? 0
  return magic.held
    .map((held) => {
      const result = concentrationHit(held, theirRoll)
      return result.broken
        ? `${heldName(held)} breaks (their ${theirRoll} beats your ${held.value})`
        : `${heldName(held)}'s die ${result.from} → ${result.to}`
    })
    .join(', ')
})

/** Letting go of a held spell, whenever you like. */
function letGo(held: HeldSpell) {
  const magicBefore = snap(magic)
  magic.held = magic.held.filter((h) => h.id !== held.id)
  syncLockedDice(magic, turn.rolled)
  record(turn, 'event/let-go', `Let go of ${heldName(held)}`, undefined, { magicBefore })
}

/** Back to no charge, e.g. to fix a mistake from an earlier turn. */
function clearCharge() {
  const magicBefore = snap(magic)
  for (const m of MAGIC_VALUES) magic.charge[m.color] = 0
  record(turn, 'event/clear-charge', 'Charge cleared', undefined, { magicBefore })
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
          or are used up for this turn. Bows and crossbows also use up an arrow or bolt from your inventory for each shot.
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
          <strong>Medical kits:</strong> one makes a Medicine check easier, and that check uses it up, whether it passes or
          not. Undo gives it back.
        </p>
        <p>
          <strong>Severe wounds:</strong> a hit that takes you down, or hits you while you're down, can leave one. Every
          turn, keep each closed with dice under 🩹 Wounds: one left open deals its damage when the turn ends.
        </p>
        <p>
          <strong>Incapacitated:</strong> with a wound over {{ INCAPACITATED_OVER }} you're out for the rest of the
          combat. Bleeding or poisoned, make a Constitution check every turn, or die: not rolled by the end of the turn,
          it's rolled for you. At
          {{ KILLING_BLOW_FROM }} or more, an enemy can go for a killing blow. It has to declare it first, so your allies
          can step in: attack or distract it, shield you, take the hit, use magic. If nobody does, it succeeds.
        </p>
        <p>
          <strong>Weapons:</strong> only the actions your proficiency unlocks are listed, each with its damage. Under the
          abilities: what unlocks next.
        </p>
        <p>
          <strong>Magic:</strong> spend dice on ✨ Charge: each adds what it shows to that colour, up to your magic value,
          and it stays until you use it. Casting a spell takes its cost in charge, and no dice. Each spell once per turn.
        </p>
        <p>
          The charge a spell uses is its roll. Resisting it is a saving throw: a d20 with the spell's difficulty and its
          roll on it, equal to or under the stat.
        </p>
        <p>
          A 🔒 concentration spell also locks one of your unspent dice: it keeps its number every turn while you hold the
          spell. A hit with a higher roll breaks it; any other hit takes 1 off. Let go whenever you like: the die is free
          again from your next turn.
        </p>
        <p>
          <strong>Initiative:</strong> the side that has it acts. Without it you can only react, until you're attacked and
          don't stop it: then you can attack back, with one action. Stop an attack, and your side gets the initiative.
          Pass to keep the dice you have left: once everyone on your side passed or has no dice, the enemies get it.
        </p>
        <p>
          <strong>In a GM's lobby:</strong> the GM starts each turn. Pick the enemy an attack or spell is for, and what
          came of it shows in your list. An enemy's attack on you shows on top: stop it with one of the reactions next to
          it, or take the hit. Treat someone's wound under ➡️ Actions, and it goes down on their device. Your GM sees your
          health, dice and what you used, and can change your health.
        </p>
        <p>
          <strong>Undo last</strong> takes back the last thing this turn: an ability, a hit or a heal, and what it did to
          someone else.
        </p>
        <p>Everything here is saved in this browser: after a reload you go on where you were.</p>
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
            <button type="button" class="small" aria-label="Lose 1 health" @click="adjustHealth(play, sheet.health, -1)">−</button>
            <strong>{{ condition.health }}</strong>
            <span class="muted small">/ {{ sheet.health }}</span>
            <button
              type="button"
              class="small"
              aria-label="Heal 1"
              :disabled="condition.health >= sheet.health"
              @click="adjustHealth(play, sheet.health, 1)"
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
          <span v-if="open.length" class="small play-todo">
            {{ open.length > 1 ? `${open.length} open wounds` : 'Open wound' }}: {{ openDamage(open) }} damage when this turn ends
          </span>
          <button v-if="needsSave" type="button" class="small play-alert" @click="rollSave">
            Roll your Constitution check
          </button>
          <MagicDiamond v-if="canCharge" class="play-charge" :values="chargeByName" :max="sheet.magic" size="small" />
        </div>
      </div>

      <IncomingAttacks :character-id="character.id" :defences="defencesFor" />

      <!-- An attack or a spell, in the GM's fight: at whom? -->
      <div v-for="entry in toAim" :key="entry.id" class="incoming-attack outgoing-attack">
        <span>
          <strong>{{ entry.name }}</strong><template v-if="entry.strike"> ({{ strikeText(entry.strike) }})</template>
        </span>
        <span class="incoming-answers">
          <button
            v-for="enemy in enemies"
            :key="enemy.id"
            type="button"
            class="small"
            :class="{ primary: enemy.state === 'up' }"
            @click="aim(play, entry, enemy.id)"
          >
            → {{ enemy.name }}<template v-if="enemy.state !== 'up'"> ({{ STATE_LABELS[enemy.state].toLowerCase() }})</template>
          </button>
          <button type="button" class="small" @click="entry.aiming = false">
            {{ entry.aimed?.length ? 'Nobody else' : 'Something else' }}
          </button>
        </span>
      </div>

      <div class="play-dice-row">
        <button v-if="mustRoll" type="button" class="play-alert" @click="roll">Turn {{ fight?.turn }}: roll your dice</button>
        <strong v-else-if="fight">Turn {{ fight.turn }}</strong>
        <button v-else type="button" class="primary" @click="roll">{{ rolled.length ? 'New turn' : 'Roll energy dice' }}</button>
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
                  ? `Locked: holding ${lockedFor(i)}. Let go of it under Magic`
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
        <span v-if="initiative && !mustRoll" class="play-initiative" :class="`is-${initiative.tone}`" role="status">
          {{ initiative.text }}
          <button v-if="initiative.tone === 'ours' && unspent.length" type="button" class="small" @click="passTurn(play, true)">Pass</button>
          <button v-else-if="passed && !fight?.over" type="button" class="small" @click="passTurn(play, false)">Not yet</button>
          <button v-else-if="initiative.tone === 'counter'" type="button" class="small" @click="turn.mayCounter = false">No</button>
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
            <span v-for="(entry, n) in turnLog" :key="n" class="play-log-entry">{{ entry.name }}<template v-if="entry.dice.length && !entry.key.startsWith('spell/')"> ({{ diceText(entry.dice) }})</template><span v-if="entry.note" class="play-log-note">: {{ entry.note }}</span><span v-for="at in entry.aimed" :key="at.id" class="play-log-note">{{ ` ${aimedText(at)}` }}</span></span>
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
      </div>
      <p v-if="cards.length === 0" class="muted small">No weapon or shield.</p>
      <p v-for="note in cardNotes" :key="note" class="muted small play-unlocks">{{ note }}</p>
      <div v-if="ownWeapon" class="row wrap play-drop">
        <template v-if="weaponState === 'hand'">
          <button type="button" class="small" @click="moveWeapon('dropped', `Dropped your ${ownWeapon.name}`)">
            Drop your {{ ownWeapon.name }}
          </button>
        </template>
        <template v-else-if="weaponState === 'sheathed' && quickDraw">
          <button type="button" class="small" @click="moveWeapon('hand', `Drew your ${ownWeapon.name}`)">
            Draw your {{ ownWeapon.name }}
          </button>
        </template>
        <template v-else>
          <span class="muted small">{{ ownWeapon.name }}: {{ weaponState === 'dropped' ? 'dropped' : 'sheathed' }}</span>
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
                    · damage {{ ability.damage }}</template> · {{ perTurnText(ability) }}<template v-if="ability.ammo">
                    · uses {{ ability.ammo.count }} × {{ ability.ammo.item.name }}</template>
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
                <p v-if="ability.spell?.save">{{ saveText(ability.spell) }}</p>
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

        <!-- Someone else treating you. In a lobby, they do it from their own Play tab. -->
        <form v-if="isDown && !othersOf(character.id)" class="play-form" @submit.prevent="onTreatedBy">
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
          <KitPicker v-if="medicine > 0" v-model="kitId" :kits="kits" class="inline small" />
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
              <button
                type="button"
                class="small"
                title="Treated in downtime, or given by mistake"
                @click="removeSevere(play, wound.id)"
              >
                Remove
              </button>
            </li>
          </ul>
        </template>

        <!-- A wound over 20: a killing blow, and the Constitution check when actively hurting -->
        <div v-if="danger" class="play-danger">
          <button type="button" class="small" @click="killingBlow(play)">A killing blow landed</button>
        </div>
        <template v-if="isDown">
          <label class="inline small">
            <input v-model="condition.hurting" type="checkbox" />
            Actively hurting, e.g. bleeding or poisoned
          </label>
          <label v-if="condition.hurting" class="inline small">
            Someone tends to you: the check is
            <input v-model.number="condition.tended" class="narrow" type="number" min="0" max="20" />
            easier
          </label>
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
            @click="combatOver(play, sheet)"
          >
            The combat is over
          </button>
          <button type="button" class="small" :disabled="isFull" @click="fullHealth(play, sheet.health)">Back to full health</button>
        </div>
      </div>

      <!-- Movement: your species' movement every turn, plus any dice spent on Move -->
      <div class="panel stack">
        <div class="panel-head">
          <h2>Movement</h2>
          <span class="muted small">{{ movementNow }} meters this turn</span>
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
          <li v-for="trait in movementTraits" :key="trait.id">
            <strong>{{ trait.name }}:</strong> {{ trait.effects }}
          </li>
        </ul>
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
          <p v-if="magic.held.length === 0" class="muted small">Not holding a spell.</p>
          <ul v-else class="play-wounds">
            <li v-for="held in magic.held" :key="held.id">
              <span>
                <strong>{{ heldName(held) }}</strong>
                <span class="play-held-die" :title="`The locked d${held.size}`">🔒 {{ held.value }}<small>d{{ held.size }}</small></span>
              </span>
              <span class="small muted">A roll over {{ held.value }} breaks it</span>
              <button type="button" class="small" @click="letGo(held)">Let go</button>
            </li>
          </ul>
        </div>
      </div>
      <ul v-if="sheet.spells.length" class="play-spells">
        <InfoTip
          v-for="spell in sheet.spells"
          :key="spell.id"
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
    </div>

    <!-- Checks: d20, equal to or under the number passes -->
    <div class="panel stack">
      <div class="panel-head">
        <h2>Checks</h2>
        <span class="muted small">d20, equal or under passes</span>
      </div>
      <SavingThrow :stats="sheet.stats" />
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
          {{ pickFor.ability.spell ? `${pickFor.ability.name}: lock which die?` : `${pickFor.ability.name}: which dice?` }}
        </h2>
        <p class="muted small">{{ rollText(pickFor.ability) }} · {{ pickFor.ability.source }}</p>
        <div v-if="isMedicine(pickFor.ability.key) && kits.length" class="play-form play-pick-kit">
          <KitPicker v-model="kitId" :kits="kits" class="inline small" />
          <span class="small muted">{{ medicineText }}</span>
        </div>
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

/* Who has the initiative: green when they can act */
.play-initiative {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-left: auto;
  font-weight: 600;
  color: var(--muted);
}

.play-initiative.is-ours,
.play-initiative.is-counter {
  color: #2f6b2a;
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

.play-pick-kit {
  margin: 0.5rem 0;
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
  gap: 0.5rem;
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
