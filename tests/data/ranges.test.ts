import { expect, it } from 'vitest'
import { usualPoints } from '@/data/armors'
import { describeRange } from '@/data/ranges'
import { describeCasting, GAME_SPELLS } from '@/data/spells'
import { armor } from '../make'

it('ranges are shown in meters', () => {
  expect(describeRange('reach')).toBe('reach (2 m)')
  expect(describeRange('self')).toBe('yourself')
})

it("every one of the game's spells says how far it gets", () => {
  expect(GAME_SPELLS.filter((spell) => spell.range === null)).toEqual([])
  expect(describeCasting(GAME_SPELLS.find(({ name }) => name === 'Fireball')!)).toContain('long (30 m)')
})

it("armor from before it had points gets the game's, or what's usual for its type", () => {
  expect(usualPoints(armor('Scale armor'), 'light')).toBe(2)
  expect(usualPoints('homebrew', 'heavy')).toBe(3)
})
