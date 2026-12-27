import type { DataConnection } from 'peerjs'
import { beforeEach, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { passThing } from '@/logic/lobby/hostFight'
import { sendExperience } from '@/logic/lobby/hostGiving'
import { hosted, playerConnections, type HostedLobby } from '@/logic/lobby/hostState'
import type { Character } from '@/types'
import { aCharacter, item } from '../../make'

// The GM's side of a lobby, with connections that only keep what's sent.

const arrows = { kind: 'items', id: item('Arrow') } as const
let sent: { to: string; message: Record<string, unknown> }[]
let lobby: HostedLobby

function join(id: string, character: Character) {
  playerConnections.set(id, { open: true, send: (message: Record<string, unknown>) => sent.push({ to: id, message }) } as unknown as DataConnection)
  return { id, name: id, connected: true, characterId: character.id, reroll: null, entering: null, play: null }
}

beforeEach(async () => {
  sent = []
  const { campaigns, create } = useCampaigns()
  const campaign = campaigns.value[0] ?? create('Test', '')
  const ada = aCharacter({ name: 'Ada', inventory: [{ ...arrows, count: 12 }] })
  const bo = aCharacter({ name: 'Bo', inventory: [] })
  campaigns.value[0].characters = [ada, bo].map((character) => ({ character, player: character.name, savedAt: '' })) as never
  hosted.value = { campaignId: campaign.id, code: 'ABCDE', status: 'open', error: '', players: [join('p1', ada), join('p2', bo)], attacks: {} }
  lobby = hosted.value!
  // Opening a lobby tells everyone about the party: not what's tested here.
  await nextTick()
  sent = []
})

const hand = (count: number) =>
  passThing(lobby, lobby.players[0], { type: 'hand', characterId: lobby.players[1].characterId!, thing: arrows, count })

it('several of one thing go from one to the other at once', () => {
  hand(10)
  expect(sent.map(({ to, message }) => [to, message.change, message.count, message.who])).toEqual([['p2', 'give', 10, 'Ada'], ['p1', 'take', 10, 'Bo']])
})

it('nobody hands over more than they have', () => {
  hand(13)
  expect(sent).toEqual([])
})

it('experience goes to the character a player brought', () => {
  expect(sendExperience('p2', { Swords: 5 })).toBe(true)
  expect(sent).toEqual([{ to: 'p2', message: { type: 'experience', characterId: lobby.players[1].characterId, experience: { Swords: 5 } } }])
  expect(sendExperience('gone', { Swords: 5 })).toBe(false)
})
