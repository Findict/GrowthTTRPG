import { computed, reactive, watch } from 'vue'
import { freshMagic, type MagicState } from './magic'
import { freshCondition, type Condition } from './wounds'

// Play tab (draft): each character's health and wounds, and their charge and held spells, saved in the browser so a
// reload doesn't lose the fight. Kept apart from the saved characters (logic/storage), so the draft can be taken out
// in one piece.

const STORAGE_KEY = 'tomes-and-homes.play'
const MAGIC_KEY = 'tomes-and-homes.play.magic'

function load<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as Record<string, T>) : {}
  } catch {
    return {}
  }
}

const conditions = reactive<Record<string, Condition>>(load<Condition>(STORAGE_KEY))
const magics = reactive<Record<string, MagicState>>(load<MagicState>(MAGIC_KEY))

watch(conditions, (all) => localStorage.setItem(STORAGE_KEY, JSON.stringify(all)), { deep: true })
watch(magics, (all) => localStorage.setItem(MAGIC_KEY, JSON.stringify(all)), { deep: true })

/** The character's condition. The first time, they start at full health. */
export function useCondition(id: string, health: number): Condition {
  conditions[id] = { ...freshCondition(health), ...conditions[id] }
  return conditions[id]
}

/** The character's charge and held spells. The first time, nothing. */
export function useMagic(id: string): MagicState {
  const fresh = freshMagic()
  const saved = magics[id]
  magics[id] = { charge: { ...fresh.charge, ...saved?.charge }, held: saved?.held ?? [] }
  return magics[id]
}

// Dropping your weapon to fight with your fists (Rules/Equipment/Weapons#Fighting with your fists).
const DROPPED_KEY = 'tomes-and-homes.play.dropped'
const dropped = reactive<Record<string, boolean>>(load<boolean>(DROPPED_KEY))
watch(dropped, (all) => localStorage.setItem(DROPPED_KEY, JSON.stringify(all)), { deep: true })

/** Whether the character has dropped their weapon, and fights with their fists. */
export function useDroppedWeapon(id: string) {
  return computed({
    get: () => dropped[id] ?? false,
    set: (value: boolean) => {
      if (value) dropped[id] = true
      else delete dropped[id]
    },
  })
}
