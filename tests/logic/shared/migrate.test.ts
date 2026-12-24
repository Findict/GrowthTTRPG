import { expect, it, vi } from 'vitest'
import { storage } from '../../browser'

// Saves from older versions, brought up to date before anything reads them.

async function migrate() {
  vi.resetModules()
  await import('@/logic/shared/migrate')
}
const read = (key: string) => JSON.parse(storage.getItem(key) ?? 'null')

it("moves saves from the game's old name, but not over newer ones", async () => {
  storage.setItem('tomes-and-homes.characters', '["old"]')
  storage.setItem('tomes-and-homes.homebrew', '["old"]')
  storage.setItem('growth.homebrew', '["new"]')
  await migrate()
  expect([read('growth.characters'), read('growth.homebrew')]).toEqual([['old'], ['new']])
  expect(storage.getItem('tomes-and-homes.characters')).toBeNull()
})

it("turns a campaign's own enemies into creatures, one for each in an encounter", async () => {
  const campaign = {
    id: 'c',
    name: 'Myrria',
    enemies: [{ id: 'e1', name: 'Wolf', health: 6, dice: [6] }, { id: 'e2', name: 'Wolf', health: 9 }],
    encounters: [{ id: 'x', enemies: [{ enemyId: 'e2', count: 3 }, { enemyId: 'gone', count: 1 }] }],
  }
  storage.setItem('growth.campaigns', JSON.stringify([campaign]))
  await migrate()
  const [moved] = read('growth.campaigns')
  const [dataset] = read('growth.homebrew')
  expect(moved).not.toHaveProperty('enemies')
  expect(moved.settings.homebrew).toBe(dataset.id)
  expect(dataset.creatures).toMatchObject([{ name: 'Wolf', health: 6, dice: [6] }, { name: 'Wolf (2)', health: 9 }])
  expect(moved.encounters[0].enemies.map((enemy: { creature: string }) => enemy.creature)).toEqual(['Wolf (2)', 'Wolf (2)', 'Wolf (2)'])

  // Once is enough.
  const after = storage.getItem('growth.campaigns')
  await migrate()
  expect(storage.getItem('growth.campaigns')).toBe(after)
})

it("leaves a save it can't read as it is", async () => {
  storage.setItem('growth.campaigns', '[{"enemies":')
  await migrate()
  expect(storage.getItem('growth.campaigns')).toBe('[{"enemies":')
})
