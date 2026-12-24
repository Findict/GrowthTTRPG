import { computed, reactive, watch } from 'vue'
import { toId } from '@/data/ids'
import { loadRecord, readFields, save } from '@/logic/shared/saved'
import { freshMagic, type MagicState } from './magic'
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

// Your weapon in a fight (Rules/Equipment/Weapons#Fighting with your fists): in your hands, dropped (for free), or
// sheathed with your shield (for a die). Either way you fight with your fists.
export type WeaponState = 'hand' | 'dropped' | 'sheathed'
const WEAPON_STATES: WeaponState[] = ['hand', 'dropped', 'sheathed']

const WEAPON_KEY = 'growth.play.weapon'
/** Older saves only knew dropping: true or false. */
const DROPPED_KEY = 'growth.play.dropped'

function loadWeapons(): Record<string, WeaponState> {
  const states = loadRecord(WEAPON_KEY, 'Where a weapon is', (value) => WEAPON_STATES.find((state) => state === value) ?? null)
  if (localStorage.getItem(DROPPED_KEY) !== null) {
    for (const [id, dropped] of Object.entries(loadRecord(DROPPED_KEY, 'Dropped weapons', Boolean))) if (dropped && !states[id]) states[id] = 'dropped'
    save(WEAPON_KEY, states)
    localStorage.removeItem(DROPPED_KEY)
  }
  return states
}

const weapons = reactive<Record<string, WeaponState>>(loadWeapons())
watch(weapons, (all) => save(WEAPON_KEY, all), { deep: true })

/** Where the character's weapon is: in their hands unless they dropped or sheathed it. */
export function useWeaponState(id: string) {
  return computed({
    get: (): WeaponState => weapons[id] ?? 'hand',
    set: (value: WeaponState) => {
      if (value === 'hand') delete weapons[id]
      else weapons[id] = value
    },
  })
}
