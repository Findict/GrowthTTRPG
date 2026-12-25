import { computed, reactive, watch } from 'vue'
import { toId } from '@/data/ids'
import { loadRecord, readFields, save } from '@/logic/shared/saved'
import { freshMagic, type MagicState } from './magic'
import { toMarks, type FightMarks } from './marks'
import { freshCondition, type Condition } from './wounds'

// Play tab (draft): each character's health and wounds, and their charge and held spells, saved in the browser so a
// reload doesn't lose the fight. Kept apart from the saved characters (logic/character/storage), so the draft can be taken out
// in one piece.

const STORAGE_KEY = 'growth.play'
const MAGIC_KEY = 'growth.play.magic'

const conditions = reactive<Record<string, Condition>>(loadRecord(STORAGE_KEY, 'Health and wounds', readFields<Condition>))
const magics = reactive<Record<string, MagicState>>(loadRecord(MAGIC_KEY, 'Charge and held spells', readFields<MagicState>))

watch(conditions, (all) => save(STORAGE_KEY, all), { deep: true })
watch(magics, (all) => save(MAGIC_KEY, all), { deep: true })

/** Made whole since the app opened. After that it's the same object every time: more than one screen holds on to it. */
const wholeConditions = new Set<string>()
const wholeMagics = new Set<string>()

/** The character's condition. The first time, they start at full health. */
export function useCondition(id: string, health: number): Condition {
  if (!wholeConditions.has(id)) {
    wholeConditions.add(id)
    conditions[id] = { ...freshCondition(health), ...conditions[id] }
  }
  return conditions[id]
}

/** The character's charge and held spells. The first time, nothing. */
export function useMagic(id: string): MagicState {
  if (!wholeMagics.has(id)) {
    wholeMagics.add(id)
    const saved = magics[id]
    // Older saves have the spells by name.
    const held = (saved?.held ?? []).map((one) => ({ ...one, spell: toId('spells', one.spell) }))
    magics[id] = { charge: { ...freshMagic().charge, ...saved?.charge }, held }
  }
  return magics[id]
}

// What the fight they're in left on them (logic/character/marks).
const MARKS_KEY = 'growth.play.marks'
const marks = reactive<Record<string, FightMarks>>(loadRecord(MARKS_KEY, 'What a fight left', toMarks))
watch(marks, (all) => save(MARKS_KEY, all), { deep: true })

/** What the fight left on the character so far. The same object every time. */
export function useMarks(id: string): FightMarks {
  marks[id] ??= toMarks(null)
  return marks[id]
}

// Lucky: whether today's reroll is used. It's back when a day ends (./rest).
const LUCK_KEY = 'growth.play.lucky'
const luck = reactive<Record<string, boolean>>(loadRecord(LUCK_KEY, "Whether today's luck is used", Boolean))
watch(luck, (all) => save(LUCK_KEY, all), { deep: true })

export const useLuckUsed = (id: string) =>
  computed({
    get: () => luck[id] === true,
    set: (used: boolean) => {
      if (used) luck[id] = true
      else delete luck[id]
    },
  })

// The last day that ended for each character, by its id: each one is rested for once.
const DAY_KEY = 'growth.play.day'
const days = reactive<Record<string, string>>(loadRecord(DAY_KEY, 'The last day that ended', String))
watch(days, (all) => save(DAY_KEY, all), { deep: true })

/** A day ended for the character. False: they had that one already. */
export function markDay(id: string, day: string): boolean {
  if (days[id] === day) return false
  days[id] = day
  return true
}

// Your weapon in a fight (Rules/Equipment/Weapons#Fighting with your fists): in your hands, or dropped: then
// you fight with your fists. A sheathed one is in the inventory, like anything else you carry.
export type WeaponState = 'hand' | 'dropped'

const WEAPON_KEY = 'growth.play.weapon'
/** Older saves only knew dropping: true or false. */
const DROPPED_KEY = 'growth.play.dropped'

function loadWeapons(): Record<string, WeaponState> {
  const states = loadRecord(WEAPON_KEY, 'Where a weapon is', (value): WeaponState => (value === 'dropped' ? value : 'hand'))
  if (localStorage.getItem(DROPPED_KEY) !== null) {
    for (const [id, dropped] of Object.entries(loadRecord(DROPPED_KEY, 'Dropped weapons', Boolean))) if (dropped && !states[id]) states[id] = 'dropped'
    save(WEAPON_KEY, states)
    localStorage.removeItem(DROPPED_KEY)
  }
  return states
}

const weapons = reactive<Record<string, WeaponState>>(loadWeapons())
watch(weapons, (all) => save(WEAPON_KEY, all), { deep: true })

/** Where the character's weapon is: in their hands unless they dropped it. */
export function useWeaponState(id: string) {
  return computed({
    get: (): WeaponState => weapons[id] ?? 'hand',
    set: (value: WeaponState) => {
      if (value === 'hand') delete weapons[id]
      else weapons[id] = value
    },
  })
}
