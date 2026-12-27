import { expect, it } from 'vitest'
import { usualPoints } from '@/data/armors'
import { Entry } from '@/data/load'
import { describeRange, readRange } from '@/data/ranges'
import { describeCasting, GAME_SPELLS } from '@/data/spells'
import { armor } from '../make'

it('ranges are shown in meters', () => {
  expect(describeRange(10)).toBe('10 m')
})

it('a range with a name, from an older homebrew file, is read as meters', () => {
  const read = (range: unknown) => readRange(new Entry('test', { range }))
  expect(['self', 'touch', 'close', 'reach', 'short', 'long', 5].map(read)).toEqual([0, 1, 1, 2, 10, 30, 5])
  expect(() => read('far')).toThrow('"range" should be a number')
})

it("every one of the game's spells says how far it gets", () => {
  expect(GAME_SPELLS.filter((spell) => spell.range === null)).toEqual([])
  expect(describeCasting(GAME_SPELLS.find(({ name }) => name === 'Fireball')!)).toContain('· 30 m ·')
})

it("armor from before it had points gets the game's, or what's usual for its type", () => {
  expect(usualPoints(armor('Scale armor'), 'light')).toBe(2)
  expect(usualPoints('homebrew', 'heavy')).toBe(3)
})
