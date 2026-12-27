import { watch } from 'vue'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import { computeSheet, newId } from '@/logic/character/character'
import {
  applyAct,
  downtimeInfo,
  partyMember,
  thingFound,
  type DowntimeAct,
  type DowntimeInfo,
  type PartyMember,
} from '@/logic/downtime/downtime'
import type { Character } from '@/types'
import { changeThing } from './hostGiving'
import { hosted, playerConnections, type HostedLobby, type LobbyPlayer } from './hostState'
import { send } from './protocol'
import { addRoll } from './rolls'

// The downtime in a lobby, as the GM.

/** Everyone in the downtime: the characters the connected players brought, as the GM last saw them. */
function downtimeParty(lobby: HostedLobby, campaign: Campaign): PartyMember[] {
  const running = campaign.downtime.running
  if (!running) return []
  const ids = new Set(lobby.players.filter((p) => p.connected && p.characterId).map((p) => p.characterId as string))
  return [...ids]
    .map((id) => campaign.characters.find((copy) => copy.character.id === id)?.character)
    .filter((character): character is Character => character !== undefined)
    .map((character) => partyMember(running, character, computeSheet(character)))
}

/** A player's act in the downtime. One that can't be done (no time left, say) changes nothing: they get it as it is. */
export function takeDowntimeAct(lobby: HostedLobby, player: LobbyPlayer, act: DowntimeAct) {
  const campaigns = useCampaigns()
  const campaign = campaigns.find(lobby.campaignId)
  const characterId = player.characterId
  if (!campaign?.downtime.running || !characterId || typeof act !== 'object' || act === null) return
  const character = campaign.characters.find((copy) => copy.character.id === characterId)?.character
  const who = { id: characterId, name: character?.name || player.name }
  const party = downtimeParty(lobby, campaign)
  const before = new Set(campaign.downtime.running.log.map(({ id }) => id))
  let done = false
  campaigns.changeDowntime(campaign.id, (downtime) => {
    done = applyAct(downtime, who, act, party, newId)
  })
  // What they did and rolled goes into the GM's log too.
  for (const { id, characterName, text } of campaign.downtime.running?.log ?? [])
    if (!before.has(id)) addRoll(characterName, 'players', 'Downtime', text)
  const connection = playerConnections.get(player.id)
  if (!done && connection) {
    send(connection, { type: 'downtime', downtime: downtimeInfo(campaign.downtime, characterId, party) })
  }
  // Something they found: it's theirs now.
  const taken = done && act.kind === 'take' ? thingFound(campaign.downtime, act.placeId, act.itemId) : null
  if (taken) changeThing(player.id, 'give', taken, '')
}

// Each player sees the downtime for the character they brought, as it changes: time units, progress, the log.
watch(
  () => {
    const lobby = hosted.value
    const campaign = lobby ? useCampaigns().find(lobby.campaignId) : undefined
    if (!lobby || !campaign) return ''
    const party = downtimeParty(lobby, campaign)
    return JSON.stringify(lobby.players.map((p) => [p.id, downtimeInfo(campaign.downtime, p.characterId, party)]))
  },
  (all) => {
    if (!all) return
    for (const [playerId, downtime] of JSON.parse(all) as [string, DowntimeInfo | null][]) {
      const connection = playerConnections.get(playerId)
      if (connection) send(connection, { type: 'downtime', downtime })
    }
  },
)
