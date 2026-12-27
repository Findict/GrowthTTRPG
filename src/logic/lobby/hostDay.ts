import { newId } from '@/data/ids'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { hosted, playerConnections, type HostedLobby, type LobbyPlayer } from './hostState'
import { send } from './protocol'

// The end of a day, as the GM: everyone in the campaign rests. Characters that aren't in the lobby at that moment do when
// they're brought again.

/** Why the day can't end now, or null when it can. */
export function cantEndDay(campaignId: string): string | null {
  const campaign = useCampaigns().find(campaignId)
  if (campaign?.fight) return 'Not during a fight'
  return campaign?.downtime.running ? 'Not during a downtime: end that first' : null
}

export function endTheDay() {
  const lobby = hosted.value
  if (!lobby || cantEndDay(lobby.campaignId)) return
  useCampaigns().endDay(lobby.campaignId, newId())
  for (const player of lobby.players) sendDay(lobby, player)
}

/** Tells a player that the day ended for the character they brought, if it was in the campaign then. */
export function sendDay(lobby: HostedLobby, { id, characterId }: LobbyPlayer) {
  const day = useCampaigns().find(lobby.campaignId)?.lastDay
  const connection = playerConnections.get(id)
  if (day && connection && characterId && day.characters.includes(characterId)) send(connection, { type: 'day', characterId, day: day.id })
}
