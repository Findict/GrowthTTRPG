import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { storage } from '../../browser'

// Saves have to survive: one thing that can't be read may never cost you the rest, or itself.

const CHARACTERS = 'growth.characters'
const CAMPAIGNS = 'growth.campaigns'

const character = (name: string) => ({
  id: `id-${name}`, name, species: 'Humans', childhood: '', youngAdult: '', levels: 2, dice: [4, 4],
  experience: {}, extraPoints: {}, traits: [], weapon: null, shield: null, armor: null, spells: [],
  createdAt: '2026-01-01', updatedAt: '2026-01-01',
})

const saveAs = (key: string, value: unknown) => storage.setItem(key, JSON.stringify(value))
const savedNames = (key: string) => (JSON.parse(storage.getItem(key) ?? '[]') as { name: string }[]).map(({ name }) => name)

/** The app opened again: everything is loaded from what's saved. */
async function open() {
  vi.resetModules()
  const { unreadable, notSaved, removeUnreadable } = await import('@/logic/shared/saved')
  const { useCharacters } = await import('@/logic/character/storage')
  const { useCampaigns } = await import('@/logic/campaign/campaigns')
  return { unreadable, notSaved, removeUnreadable, ...useCharacters(), campaigns: useCampaigns().campaigns }
}

/** What's loaded and changed is written a moment later. */
async function rename(app: Awaited<ReturnType<typeof open>>, from: string, to: string) {
  app.save({ ...app.find(`id-${from}`)!, name: to })
  await nextTick()
}

beforeEach(() => vi.resetModules())

describe('characters', () => {
  it('load as they were saved', async () => {
    saveAs(CHARACTERS, [character('Ada'), character('Bram')])
    const app = await open()
    expect(app.characters.value.map(({ name }) => name)).toEqual(['Ada', 'Bram'])
    expect(app.unreadable).toHaveLength(0)
  })

  it.each([['nothing', null], ['one without dice', { id: 'x', name: 'Broken' }], ['text', 'Broken']])(
    'still load next to one that is broken: %s',
    async (_, broken) => {
      saveAs(CHARACTERS, [character('Ada'), broken, character('Bram')])
      const app = await open()
      expect(app.characters.value.map(({ name }) => name)).toEqual(['Ada', 'Bram'])
      expect(app.unreadable.map(({ text }) => text)).toEqual([JSON.stringify(broken)])

      // A change is saved, and the broken one is still there the next time, once.
      await rename(app, 'Ada', 'Ada II')
      expect(savedNames(CHARACTERS)).toEqual(['Ada II', 'Bram'])
      expect((await open()).unreadable.map(({ text }) => text)).toEqual([JSON.stringify(broken)])
    },
  )

  it("are kept word for word when the save isn't even JSON", async () => {
    const cutOff = '[{"id":"id-Ada","name":"Ad'
    storage.setItem(CHARACTERS, cutOff)
    const app = await open()
    expect(app.characters.value).toEqual([])
    expect(app.unreadable.map(({ text }) => text)).toEqual([cutOff])
  })
})

it('a broken copy in a campaign costs neither the campaign nor the other copies', async () => {
  const copy = (value: unknown) => ({ character: value, player: 'Ada', savedAt: '2026-01-01' })
  saveAs(CAMPAIGNS, [{ id: 'c', name: 'Myrria', characters: [copy(character('Ada')), copy(null)], lore: [null] }, null])
  const app = await open()
  expect(app.campaigns.value.map(({ name }) => name)).toEqual(['Myrria'])
  expect(app.campaigns.value[0].characters.map((one) => one.character.name)).toEqual(['Ada'])
  expect(app.unreadable).toHaveLength(3)
})

it('what was set aside is only gone once you remove it', async () => {
  saveAs(CHARACTERS, [null])
  const app = await open()
  app.removeUnreadable(app.unreadable[0].key)
  expect(app.unreadable).toHaveLength(0)
  expect((await open()).unreadable).toHaveLength(0)
})

describe('a full storage', () => {
  it('is reported until saving works again', async () => {
    saveAs(CHARACTERS, [character('Ada')])
    const app = await open()
    storage.full = true
    await rename(app, 'Ada', 'Ada II')
    expect([...app.notSaved]).toEqual([CHARACTERS])
    storage.full = false
    await rename(app, 'Ada', 'Ada III')
    expect([...app.notSaved]).toEqual([])
    expect(savedNames(CHARACTERS)).toEqual(['Ada III'])
  })

  it("never costs you a save that can't be set aside", async () => {
    saveAs(CHARACTERS, [character('Ada'), null])
    const before = storage.getItem(CHARACTERS)
    storage.full = true
    const app = await open()
    expect(app.characters.value).toHaveLength(1)
    storage.full = false
    await rename(app, 'Ada', 'Ada II')
    expect(storage.getItem(CHARACTERS)).toBe(before)
    expect([...app.notSaved]).toEqual([CHARACTERS])
  })
})
