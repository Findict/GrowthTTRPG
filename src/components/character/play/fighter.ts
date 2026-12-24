import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { MAGIC_VALUES, magicOf } from '@/data/magic'
import { MOVE } from '@/logic/character/abilities'
import { kitsOf } from '@/logic/character/inventory'
import { unspentOf } from '@/logic/character/paying'
import { useLuckUsed, useWeaponState } from '@/logic/character/playState'
import { hasTrait, movementOf } from '@/logic/character/traitEffects'
import { tooMuchBy } from '@/logic/character/weaponMoves'
import {
  armorNow,
  backUpHealth,
  CHECK,
  constitutionCheck,
  openWounds,
  playShown,
  STATE_LABELS,
  usePlay,
  type TurnEntry,
} from '@/logic/character/play'
import { fightOf, isCaughtOut, mustWait, rollTurn, takeBack } from '@/logic/lobby/joinFight'
import { bleedingOut, stateOf, type SevereWound } from '@/logic/character/wounds'
import type { Character, CharacterSheet, EntryId, MagicColor, MagicName } from '@/types'

// The character on the Play tab: how they're doing, this turn's dice, and the GM's fight they're in. What happens to them
// is in logic/character/play: the GM can change it too.

export function useFighter(props: { character: Character; sheet: CharacterSheet }) {
  const play = usePlay(props.character.id, props.sheet.health)
  const { condition, magic, turn, marks } = play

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
  const state = computed(() => stateOf(condition))

  /** Down or incapacitated: a wound to heal. */
  const isDown = computed(() => state.value === 'down' || state.value === 'incapacitated')

  const medicine = computed(() => props.sheet.proficiencies.Medicine ?? 0)
  const backUpWith = computed(() => backUpHealth(props.sheet))
  const passed = computed(() => turn.passedAt !== null && turn.passedAt === fight.value?.initiative.nth)

  /** The enemies have the initiative: only reactions, until it moves or there's an attack to answer. */
  const waits = computed(() => mustWait(play))

  /** Who has the initiative, and what that means for this character. Null: not in the GM's fight, or not able to act. */
  const initiative = computed<{ text: string; tone: 'ours' | 'theirs' | 'counter' } | null>(() => {
    const now = fight.value
    if (!now || state.value === 'incapacitated' || state.value === 'dead') return null
    if (now.over) return { text: 'Both sides are done', tone: 'theirs' }
    if (now.initiative.side === 'players')
      return passed.value ? { text: 'You passed', tone: 'theirs' } : { text: 'Your side has the initiative', tone: 'ours' }
    if (turn.mayCounter) return { text: 'You can attack back, with one action', tone: 'counter' }
    if (isCaughtOut(props.character.id)) return { text: "You're surprised: you can't react yet", tone: 'theirs' }
    return { text: 'The enemies have the initiative', tone: 'theirs' }
  })

  /** The enemies to aim at: the ones standing first, then the ones that are down. */
  const enemies = computed(() => {
    const there = fight.value?.enemies.filter((enemy) => enemy.state !== 'dead') ?? []
    return [...there.filter((enemy) => enemy.state === 'up'), ...there.filter((enemy) => enemy.state !== 'up')]
  })

  const unspent = computed(() => unspentOf(turn.rolled))

  function diceText(indices: number[]): string {
    return indices.map((i) => turn.rolled[i]?.value ?? '?').join(' + ')
  }

  const totalOf = (option: number[]) => option.reduce((sum, i) => sum + (turn.rolled[i]?.value ?? 0), 0)
  const isDue = (wound: SevereWound) => turn.dueIds.includes(wound.id)

  /**
   * Takes back the last thing this turn: an ability's dice and use, and any change to health and wounds. Also what it did
   * to someone else in the lobby.
   */
  const undo = () => takeBack(play)

  function onTheirRoll(event: Event) {
    const value = Number((event.target as HTMLInputElement).value)
    turn.theirRoll = Number.isFinite(value) && value > 0 ? value : null
  }

  /** The latest entry this turn that matches. */
  function lastEntry(matches: (entry: TurnEntry) => boolean): TurnEntry | null {
    return [...turnLog.value].reverse().find(matches) ?? null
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
        return `Only Move and 🩹 Wounds work. Heal the wound to 0 to get back up, with ${backUpText.value}.`
      case 'incapacitated':
        return "You're out for the rest of the combat. Your dice keep severe wounds closed by themselves."
      case 'dead':
        return 'A mistake? Undo it below.'
    }
  })

  /** The ones that deal damage when this turn ends unless they're kept closed: the ones you had when it started. */
  const dueWounds = computed(() =>
    turn.rolled.length ? condition.severe.filter((wound) => isDue(wound)) : [],
  )

  const open = computed(() => (turn.rolled.length ? openWounds(play) : []))

  /**
   * A wound over 20 and actively hurting: a Constitution check every turn, or you die. Not rolled yet when the turn ends:
   * it's rolled then. It can also be rolled by hand when it isn't due, e.g. when "hurting" was ticked late.
   */
  const lastSave = computed(() => lastEntry((entry) => entry.key === CHECK))

  const canSave = computed(() => bleedingOut(condition) && condition.hurting && (turn.saveDue || !lastSave.value))
  const needsSave = computed(() => canSave.value && turn.saveDue)
  const rollSave = () => constitutionCheck(play, props.sheet)

  /** The most charge you can hold in a colour: that magic value. */
  const chargeMax = (color: MagicColor) => props.sheet.magic[magicOf(color).name] ?? 0

  /** Charge held, by magic value: for the diamond. */
  const chargeByName = computed(
    () => Object.fromEntries(MAGIC_VALUES.map((m) => [m.name, magic.charge[m.color]])) as Record<MagicName, number>,
  )

  /** Any colour you can charge. */
  const canCharge = computed(() => MAGIC_VALUES.some((m) => chargeMax(m.color) > 0))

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

  /** Movement this turn: your species' movement, plus every die spent on Move. Undo takes a die back off. */
  const movementFromDice = computed(() =>
    turnLog.value
      .filter((entry) => entry.key === MOVE.key)
      .flatMap((entry) => entry.dice)
      .reduce((sum, i) => sum + (turn.rolled[i]?.value ?? 0), 0),
  )

  const weaponState = useWeaponState(props.character.id)

  /** How much more they carry than they can: they can't do anything until that's 0. */
  const tooMuch = computed(() => tooMuchBy(props.sheet, props.character, weaponState.value, marks))

  /** Slowed: half of it. Carrying too much: none. */
  const isSlowed = computed(() => hasTrait(props.character, 'slowed'))
  const movementNow = computed(() =>
    tooMuch.value > 0 ? 0 : movementOf(props.character, props.sheet.movement + movementFromDice.value),
  )

  /** The points of armor they have now. */
  const armor = computed(() => armorNow(props.sheet, marks))
  const luckUsed = useLuckUsed(props.character.id)
  const isLucky = computed(() => hasTrait(props.character, 'lucky'))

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

  // After an edit lowers a magic value, you can't hold more charge than that.
  watch(
    () => props.sheet.magic,
    (values) => {
      for (const m of MAGIC_VALUES) if (magic.charge[m.color] > values[m.name]) magic.charge[m.color] = values[m.name]
    },
    { immediate: true, deep: true },
  )

  return {
    armor, isLucky, isSlowed, luckUsed, marks, tooMuch, weaponState,
    backUpWith, canCharge, canSave, chargeByName, chargeMax, condition, diceText, dueWounds, enemies,
    fight, initiative, isDown, isDue, kit, kitId, kits, lastEntry, lastSave, magic, medicine,
    medicineText, movementFromDice, movementNow, mustRoll, needsSave, onTheirRoll, open, opponentRoll,
    passed, play, roll, rollSave, rolled, state, stateLabel, stateText, totalOf, turn, turnLog, undo,
    unspent, waits,
  }
}

export type Fighter = ReturnType<typeof useFighter>
