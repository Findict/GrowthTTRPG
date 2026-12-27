import { vi } from 'vitest'
import { idFromName } from '@/data/ids'
import type { Character, DieSize } from '@/types'

// What the tests make their own of.

let made = 0

/** A character with 2d4, no traits and nothing special, but for what's given. Each has an id of its own. */
export const aCharacter = (more: Partial<Character> = {}): Character => ({
  id: `character-${++made}`,
  name: 'Ada',
  species: 'Orian',
  childhood: '',
  youngAdult: '',
  traits: [],
  levels: 2,
  dice: [4, 4],
  weapon: null,
  shield: null,
  armor: null,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  ...more,
})

export const weapon = (name: string) => idFromName('weapons', name)
export const armor = (name: string) => idFromName('armors', name)
export const item = (name: string) => idFromName('items', name)
export const trait = (name: string) => idFromName('traits', name)
export const spell = (name: string) => idFromName('spells', name)

/** What the next dice show, in order: [what it shows, its size]. */
export function nextDice(...dice: [shows: number, size: DieSize | 20][]) {
  const random = vi.spyOn(Math, 'random')
  for (const [shows, size] of dice) random.mockReturnValueOnce((shows - 0.5) / size)
}
