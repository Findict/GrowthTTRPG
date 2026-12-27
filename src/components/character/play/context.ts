import { inject, provide, type InjectionKey } from 'vue'
import type { Character, CharacterSheet } from '@/types'
import { useAbilities } from './playAbilities'
import { useFighter } from './fighter'
import { useSpending } from './spending'

// What the parts of the Play tab share: the tab makes it, and each part takes what it needs with usePlayTab.

function makePlayTab(props: { character: Character; sheet: CharacterSheet }) {
  const fighter = useFighter(props)
  const abilities = useAbilities(props, fighter)
  return { ...fighter, ...abilities, ...useSpending(props, fighter, abilities) }
}

const KEY: InjectionKey<ReturnType<typeof makePlayTab>> = Symbol('play tab')

export function providePlayTab(props: { character: Character; sheet: CharacterSheet }) {
  const tab = makePlayTab(props)
  provide(KEY, tab)
  return tab
}

export function usePlayTab() {
  const tab = inject(KEY)
  if (!tab) throw new Error('Only for the parts of the Play tab')
  return tab
}
