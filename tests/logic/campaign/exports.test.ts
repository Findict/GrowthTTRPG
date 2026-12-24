import { beforeEach, describe, expect, it, vi } from 'vitest'
import { storage } from '../../browser'
import { aCharacter } from '../../make'

// A campaign's files and what its players get in the lobby: complete where they should be, and without the GM's secrets.

const SECRET = 'The innkeeper did it'

const dataset = {
  id: 'mine',
  name: 'Mine',
  traits: [{ name: 'Brave', rarity: 'common', description: 'Not afraid.', effects: '+1 Strength', mods: { Strength: 1 } }],
  items: [{ name: 'Letter', weight: 0, study: { check: 'History', reward: 'A name.', secret: SECRET } }],
  creatures: [{ name: 'Innkeeper', description: SECRET, health: 5, dice: [4], stats: {} }],
}
const lore = (name: string, shared: boolean) => ({ id: name, kind: 'person', name, text: `About ${name}`, secret: SECRET, shared, updatedAt: '' })

/** The app, opened with one campaign in it. */
async function open() {
  storage.setItem('growth.homebrew', JSON.stringify([dataset]))
  storage.setItem('growth.campaigns', JSON.stringify([{
    id: 'c', name: 'Sea raiders', description: 'At sea', lobbyCode: 'ABCDE',
    settings: { homebrew: 'mine', replaces: ['traits'], startingLevels: 4 },
    characters: [{ character: aCharacter({ name: 'Ada' }), player: 'Jo', savedAt: '' }],
    lore: [lore('Innkeeper', true), lore('Murderer', false)],
  }]))
  const campaigns = await import('@/logic/campaign/campaigns')
  return {
    ...(await import('@/logic/campaign/exports')),
    ...(await import('@/logic/lobby/protocol')),
    campaign: campaigns.useCampaigns().find('c')!,
  }
}
beforeEach(() => vi.resetModules())

describe('a file', () => {
  it.each(['ruleset', 'homebrew', 'campaign'] as const)('gives the same rules when read again: %s', async (kind) => {
    const { campaign, campaignFile, readExport } = await open()
    const read = readExport(campaignFile(campaign, kind))
    if ('error' in read) throw new Error(read.error)
    expect(read).toMatchObject({ kind, name: 'Sea raiders', changed: false, settings: { startingLevels: 4, replaces: ['traits'] } })
    expect(read.dataset?.traits.map(({ name }) => name)).toEqual(['Brave'])
  })

  it('of the whole campaign has its lore and characters, but not its lobby code', async () => {
    const { campaign, campaignFile, readExport } = await open()
    const read = readExport(campaignFile(campaign, 'campaign'))
    if ('error' in read) throw new Error(read.error)
    expect(read.campaign?.lore).toHaveLength(2)
    expect(read.campaign?.characters?.[0].character.name).toBe('Ada')
    expect(read.campaign).not.toHaveProperty('lobbyCode')
  })

  it('says so when its rules were changed by hand', async () => {
    const { campaign, campaignFile, readExport } = await open()
    const text = campaignFile(campaign, 'ruleset').replace('"startingLevels": 4', '"startingLevels": 9')
    expect(readExport(text)).toMatchObject({ changed: true })
  })

  it("that isn't one is an error, not a crash", async () => {
    const { readExport } = await open()
    for (const text of ['', 'null', '[]', '{"growth":"campaign"}', JSON.stringify(dataset)]) expect(readExport(text)).toHaveProperty('error')
  })
})

describe("the GM's secrets", () => {
  it("aren't in a ruleset file: it's for players", async () => {
    const { campaign, campaignFile } = await open()
    expect(campaignFile(campaign, 'ruleset')).not.toContain(SECRET)
    expect(campaignFile(campaign, 'homebrew')).toContain(SECRET)
  })

  it("aren't in what players get in the lobby", async () => {
    const { campaign, campaignInfo } = await open()
    const sent = JSON.stringify(campaignInfo(campaign))
    expect(sent).toContain('About Innkeeper')
    expect(sent).toContain('Letter')
    expect(sent).not.toContain(SECRET)
    expect(sent).not.toContain('Murderer')
  })
})

it("players work out the same ruleset as their GM's", async () => {
  const { campaign, campaignInfo, readCampaignInfo } = await open()
  const { campaignRuleset } = await import('@/logic/campaign/campaigns')
  expect(readCampaignInfo(JSON.parse(JSON.stringify(campaignInfo(campaign)))).ruleset.hash).toBe(campaignRuleset(campaign).hash)
})
