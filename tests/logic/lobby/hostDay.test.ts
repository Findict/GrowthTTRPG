import type { DataConnection } from 'peerjs'
import { expect, it, vi } from 'vitest'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { newEncounter } from '@/logic/encounters/encounters'
import { startFight } from '@/logic/encounters/fight'
import { cantEndDay, endTheDay, sendDay } from '@/logic/lobby/hostDay'
import { hosted, playerConnections, type LobbyPlayer } from '@/logic/lobby/hostState'
import { aCharacter } from '../../make'

const campaigns = useCampaigns()

it('ending the day tells everyone in the campaign then, also those who come back later', () => {
  const { id: campaignId } = campaigns.create('Test', '')
  const [ada, bo, late] = ['Ada', 'Bo', 'Late'].map((name) => aCharacter({ name }))
  for (const character of [ada, bo]) campaigns.keepCopy(campaignId, character, character.name)
  const messages: { characterId: string }[] = []
  const connection = { open: true, send: vi.fn((message) => messages.push(message)) } as unknown as DataConnection
  playerConnections.set('p', connection)
  const player = (characterId: string) => ({ id: 'p', connected: true, characterId }) as LobbyPlayer
  hosted.value = { campaignId, code: '', status: 'open', error: '', players: [player(ada.id)], attacks: {} }

  campaigns.setFight(campaignId, startFight(newEncounter('Fight')))
  expect(cantEndDay(campaignId)).toMatch(/fight/)
  endTheDay()
  expect(messages).toEqual([])

  campaigns.setFight(campaignId, null)
  endTheDay()
  sendDay(hosted.value, player(bo.id))
  // Not in the campaign yet when the day ended.
  campaigns.keepCopy(campaignId, late, 'Late')
  sendDay(hosted.value, player(late.id))
  expect(messages.map(({ characterId }) => characterId)).toEqual([ada.id, bo.id])
})
