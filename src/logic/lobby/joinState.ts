import type { DataConnection } from 'peerjs'
import { ref } from 'vue'
import type { DowntimeInfo } from '@/logic/downtime/downtime'
import type { Character } from '@/types'
import type { Attack, CampaignInfo, FightInfo, OfferKind, PartyFighter } from './protocol'

// The lobby this browser joined, as a player, and the connection to the GM. What happens in it is in join.

export interface JoinedLobby {
  code: string
  player: string
  /** Lost: the connection to the GM dropped. Refused: the GM's app said no, see `error`. */
  status: 'connecting' | 'joined' | 'lost' | 'refused' | 'error'
  /** Trying to get back in by itself. */
  rejoining: boolean
  /** The last connection to the GM, so their app knows who's back. */
  connection: string
  error: string
  /** The campaign, as the GM shows it. Empty until joined. */
  campaign: CampaignInfo
  /** The character brought to the lobby. */
  characterId: string | null
  /** Characters the GM sent, waiting for the player to say yes. */
  offers: { kind: OfferKind; character: Character; savedAt: string }[]
  /** The downtime going on, for the character brought. */
  downtime: DowntimeInfo | null
  /** Asking the GM for a new draw of traits, and their answer. Null: not asking. */
  reroll: 'asked' | 'allowed' | 'refused' | null
  /** What the GM changed on their characters, e.g. a trait given: shown until they close it. */
  news: string[]
  /** The character they asked the GM to bring: made with other rules, or in play in another campaign. */
  asking: string | null
  /** The fight going on. Null: no fight. */
  fight: FightInfo | null
  /** Everyone's characters in the lobby, this player's too. */
  party: PartyFighter[]
  /** Enemies' attacks on the character brought, not answered yet. */
  attacks: Attack[]
}

/** The lobby this browser joined, as a player. One at a time. */
export const joined = ref<JoinedLobby | null>(null)

export let gmConnection: DataConnection | null = null

export function setGmConnection(connection: DataConnection | null) {
  gmConnection = connection
}
