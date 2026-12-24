import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

// Rolling a check by clicking a stat or a proficiency, anywhere on the character sheet. The sheet provides the place where
// it's rolled (CheckRoll); without one, e.g. in the character creator, there's nothing to click.

/** What the check is on, and how good they are at it. */
export interface PickedCheck {
  name: string
  value: number
}

const KEY: InjectionKey<Ref<PickedCheck | null>> = Symbol('check')

export function provideCheck() {
  const picked = ref<PickedCheck | null>(null)
  provide(KEY, picked)
  return picked
}

/** What makes something on the sheet clickable, to bind to it. Nothing, where checks can't be rolled. */
export function useCheckable() {
  const picked = inject(KEY, null)
  return (name: string, value: number): Record<string, unknown> => {
    if (!picked) return {}
    const pick = () => (picked.value = { name, value })
    return {
      class: 'checkable',
      role: 'button',
      'aria-label': `${name} ${value}: roll a check`,
      onClick: pick,
      onKeydown: (event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        pick()
      },
    }
  }
}
