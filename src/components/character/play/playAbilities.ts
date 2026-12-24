import { computed } from 'vue'
import { MAGIC_VALUES } from '@/data/magic'
import { idFromName } from '@/data/ids'
import { missingNeeds } from '@/data/spells'
import { ammoOf, findCard, isUnarmed, nextUnlock, unlockedActions } from '@/data/weapons'
import { cardActions, closeWound, DODGE, MOVE, RECOVER, TREAT, type BaseAbility } from '@/logic/character/abilities'
import { equippedCards, withLevels } from '@/logic/character/character'
import { countOf } from '@/logic/character/inventory'
import { log } from '@/logic/character/play'
import { useWeaponState, type WeaponState } from '@/logic/character/playState'
import { othersOf } from '@/logic/lobby/joinFight'
import type { PartyFighter } from '@/logic/lobby/protocol'
import type { Character, CharacterSheet, Item, MagicColor, Spell } from '@/types'
import type { Fighter } from './fighter'

// Everything the character on the Play tab can do: what's on their cards, magic, wounds, and what anyone can do. Whether
// they can do it now is in spending.

export interface Ability extends BaseAbility {
  /** Where it comes from: a card's name, or "Anyone". */
  source: string
  effect: string
  /** What it deals when it hits: the card's or the spell's number. */
  damage?: number
  /** Aimed at someone: it deals damage, has to be resisted, or does something to them, like Hook. */
  aimed?: boolean
  /** What it uses up from the inventory, e.g. an arrow. */
  ammo?: { item: Item; count: number }
  /** Why it can't be used at all, e.g. a spell you no longer have the magic for. */
  cant?: string
  /** Charging this colour: like Move, any die will do. */
  charge?: MagicColor
  /** Casting this spell, with charge. A concentration spell also locks a die. */
  spell?: Spell
  /** Treating this character's wound: someone else in the lobby. */
  patient?: PartyFighter
  /** Sheathing, drawing or picking up your weapon: where it is afterwards. */
  weapon?: WeaponState
}

/** What anyone can do (logic/character/abilities), as a player reads it. */
export const MOVES: Ability = { ...MOVE, source: 'Anyone', effect: 'Spend a die to move further: it adds what it shows.' }
export const DODGES: Ability = { ...DODGE, source: 'Anyone', effect: 'You get out of the way of the attack.' }
const RECOVERS: Ability = {
  ...RECOVER,
  source: 'Anyone',
  effect: 'A Medicine check with any die: pass, and your wound goes down by what it shows.',
}
const TREATS: Ability = {
  ...TREAT,
  source: 'Anyone',
  effect:
    "A Medicine check with any die, on someone who's down or incapacitated: pass, and their wound goes down by what it shows.",
}

/** Recover or Treat: a Medicine check, that can use up a medical kit. */
export const isMedicine = (key: string) => key === RECOVER.key || key.startsWith(TREAT.key)

/** The trait that makes drawing a sheathed weapon free: it had this name when it got its id. */
const QUICK_DRAW = idFromName('traits', 'Quick Draw')

export function useAbilities(props: { character: Character; sheet: CharacterSheet }, fighter: Fighter) {
  const { chargeMax, condition, isDown, turn } = fighter

  /** In a lobby: one for each of the others with a wound, to pick whose to treat. */
  const treatAbilities = computed<Ability[]>(() => {
    const others = othersOf(props.character.id)
    if (!others) return [TREATS]
    const wounded = others.filter((other) => other.state === 'down' || other.state === 'incapacitated')
    if (wounded.length === 0) return [{ ...TREATS, cant: 'Nobody else is down' }]
    return wounded.map((patient) => ({
      ...TREATS,
      key: `${TREAT.key}/${patient.characterId}`,
      name: `Treat ${patient.name}: wound ${patient.wound}`,
      patient,
    }))
  })

  /** Each severe wound: every turn, its own dice adding up to at least its severity, or it deals damage. */
  const woundAbilities = computed(() =>
    condition.severe.map(
      (wound): Ability => ({
        ...closeWound(condition, wound),
        source: 'Severe wound',
        effect: `Severity ${wound.severity}: spend dice adding up to ${wound.severity} or more, or it deals damage this turn.`,
      }),
    ),
  )

  const weaponState = useWeaponState(props.character.id)

  /** The weapon card picked: null when that's no weapon, your fists already. */
  const ownWeapon = computed(() => (isUnarmed(props.character.weapon) ? null : findCard(props.character.weapon)))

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
      return cardActions(card, level).map(({ key, action }) => ({
        key,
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
        MOVES,
        ...treatAbilities.value,
        ...weaponAbilities.value,
      ],
    },
    {
      title: 'Reactions',
      icon: '↩️',
      hint: "Interferes with someone else's action",
      abilities: [...cardAbilities.value.filter((a) => a.type === 'reaction'), DODGES],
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
      abilities: [...(isDown.value ? [RECOVERS] : []), ...woundAbilities.value],
    },
  ].filter((column) => column.abilities.length > 0))

  return {
    cardAbilities, cardNotes, cards, columns, moveWeapon, ownWeapon, quickDraw, shortOf, weaponState,
  }
}

export type Abilities = ReturnType<typeof useAbilities>
