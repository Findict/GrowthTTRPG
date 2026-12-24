import { ref, watch } from 'vue'
import { DEFAULT_LEVELS } from '@/data/rules'
import { GAME_BACKGROUNDS, RENAMED_CHILDHOODS } from '@/data/backgrounds'
import { idFromName } from '@/data/ids'
import { RENAMED_SPECIES } from '@/data/species'
import { isUnarmed } from '@/data/weapons'
import { copyCharacter, isSavedCharacter, withIds } from '@/logic/character/character'
import { STANDARD_RULESET } from '@/logic/rulesets/rulesets'
import { loadList, save as saveIn } from '@/logic/shared/saved'
import type { Character } from '@/types'

// Characters are saved in the browser for now.
// When the website gets a server, this is the one file to change.

const STORAGE_KEY = 'growth.characters'

const load = () =>
  loadList(STORAGE_KEY, 'your characters', 'Character', (value) => (isSavedCharacter(value) ? migrate(value) : null))

/** Brings older saves up to date with renamed things. */
function migrate(character: Character): Character {
  const species = RENAMED_SPECIES[character.species] ?? character.species
  const experience = { ...(character.experience ?? {}) }
  for (const [oldName, newName] of Object.entries(RENAMED_PROFICIENCIES)) {
    if (oldName in experience) {
      experience[newName] = (experience[newName] ?? 0) + experience[oldName]
      delete experience[oldName]
    }
  }
  // "Level points" are now "levels".
  const levels = character.levels ?? (character as { levelPoints?: number }).levelPoints ?? DEFAULT_LEVELS
  // Culture was free text, then one background from the list. Now it's two: a childhood and a young adult one.
  const old = character as Character & { levelPoints?: number; culture?: string; background?: string }
  let { childhood, youngAdult } = old as Partial<Character>
  if (childhood === undefined || youngAdult === undefined) {
    const before = old.background ?? old.culture ?? ''
    const renamed = RENAMED_CHILDHOODS[before]
    const asAdult = idFromName('backgrounds', before, 'young adult')
    childhood ??= renamed ? idFromName('backgrounds', renamed, 'childhood') : ''
    youngAdult ??= !renamed && GAME_BACKGROUNDS.some((background) => background.id === asAdult) ? asAdult : ''
  }
  // Made before there were rulesets: the Standard one (the app wasn't in use yet then).
  const ruleset = character.ruleset ?? STANDARD_RULESET.hash
  // Traits, weapons, spells and backgrounds went by name.
  const updated: typeof old = withIds({ ...character, species, experience, levels, childhood, youngAdult, ruleset })
  // Fists used to be a weapon you picked. Now no weapon means your fists.
  if (isUnarmed(updated.weapon)) updated.weapon = null
  delete updated.levelPoints
  delete updated.culture
  delete updated.background
  return updated
}

/** Proficiencies that were renamed: Lore is now History. */
const RENAMED_PROFICIENCIES: Record<string, string> = { Lore: 'History' }

const characters = ref<Character[]>(load())

watch(characters, (list) => saveIn(STORAGE_KEY, list), { deep: true })

// The app open in another tab: keep up with its changes, so neither overwrites the other.
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) characters.value = load()
})

/** Changes a saved character. In a lobby, the GM sees it too. */
export function changeCharacter(id: string, apply: (character: Character) => void) {
  const { find, save } = useCharacters()
  const saved = find(id)
  if (!saved) return
  const copy = copyCharacter(saved)
  apply(copy)
  save(copy)
}

export function useCharacters() {
  function save(character: Character) {
    const updated: Character = { ...character, updatedAt: new Date().toISOString() }
    const index = characters.value.findIndex((c) => c.id === character.id)
    if (index === -1) characters.value.push(updated)
    else characters.value[index] = updated
  }

  function remove(id: string) {
    characters.value = characters.value.filter((c) => c.id !== id)
  }

  function find(id: string): Character | undefined {
    return characters.value.find((c) => c.id === id)
  }

  return { characters, save, remove, find }
}
