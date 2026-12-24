import type { DataConnection } from 'peerjs'
import { ref } from 'vue'
import type { PlayInfo } from '@/logic/character/play'
import type { Initiative } from '@/logic/encounters/initiative'
import type { Names } from '@/logic/rulesets/rulesets'
import type { Character, EntryId } from '@/types'
import type { Attack, AttackAnswer } from './protocol'

// The lobby this browser hosts, as the GM, and the connections to its players. What happens in it is in host.

export interface LobbyPlayer {
  /** One per connection: a player who rejoins gets a new one. */
  id: string
  name: string
  connected: boolean
  /** The character they brought. The GM's copy is kept in the campaign. */
  characterId: string | null
  /** Asking for a new draw of traits: the traits they drew. Null: not asking. */
  reroll: EntryId<'traits'>[] | null
  /** Asking to bring a character made with other rules, or in play in another campaign. Null: not asking. */
  entering: { character: Character; names: Names } | null
  /** How the character they brought is doing in a fight. Null: not told yet. */
  play: PlayInfo | null
}

/** An attack sent to a player, by its id. */
export interface SentAttack {
  attack: Attack
  playerId: string
  characterId: string | null
  /** The name of the character it's on. */
  who: string
  /** Null: they haven't answered yet. */
  answer: AttackAnswer | null
  /** They stopped it, and the players got the initiative with it: how that was before. */
  initiativeBefore?: Initiative
}

export interface HostedLobby {
  campaignId: string
  code: string
  /** Reconnecting: lost the connection service for now. Players already in stay connected. */
  status: 'starting' | 'open' | 'reconnecting' | 'error'
  error: string
  players: LobbyPlayer[]
  /** The enemies' attacks sent to players, by id. */
  attacks: Record<string, SentAttack>
}

/** The lobby this browser hosts, as the GM. One at a time. */
export const hosted = ref<HostedLobby | null>(null)

export const playerConnections = new Map<string, DataConnection>()
