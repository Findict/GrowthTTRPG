import { watch } from 'vue'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { copyCharacter, newId } from '@/logic/character/character'
import type { Character, EntryId, Thing } from '@/types'
import { hosted, playerConnections } from './hostState'
import { campaignInfo, send, type CampaignInfo, type OfferKind, type ThingChange, type TraitChange } from './protocol'

// What the GM sends players: the campaign's info, characters, traits and things, and answers to what they ask.

/**
 * Sends a player a character: the GM's saved copy of one (to help them recover it), or a ready-to-go one. A ready
 * one arrives as a new character of the player's, so two players can each get one of the same.
 */
export function sendCharacter(playerId: string, kind: OfferKind, characterId: string): boolean {
  const lobby = hosted.value
  const connection = playerConnections.get(playerId)
  const campaign = lobby ? useCampaigns().find(lobby.campaignId) : undefined
  if (!connection || !campaign) return false
  const now = new Date().toISOString()
  if (kind === 'copy') {
    const copy = campaign.characters.find((c) => c.character.id === characterId)
    if (!copy) return false
    send(connection, { type: 'offer', kind, character: copy.character, savedAt: copy.savedAt })
  } else {
    const ready = campaign.ready.find((c) => c.id === characterId)
    if (!ready) return false
    const character: Character = {
      ...copyCharacter(ready),
      id: newId(),
      givenBy: { campaignId: campaign.id, readyId: ready.id },
      campaign: { id: campaign.id, name: campaign.name },
      createdAt: now,
      updatedAt: now,
    }
    send(connection, { type: 'offer', kind, character, savedAt: now })
  }
  return true
}

/** The GM's answer to a player asking for a new draw of traits. */
export function answerReroll(playerId: string, allowed: boolean) {
  const player = hosted.value?.players.find((p) => p.id === playerId)
  if (player) player.reroll = null
  const connection = playerConnections.get(playerId)
  if (connection) send(connection, { type: 'reroll', allowed })
}

/**
 * The GM's answer to a player asking to bring a character made with other rules, or in play in another campaign.
 * Allowed: they get a copy of it, in play in this campaign, without what the campaign doesn't have.
 */
export function answerEnter(playerId: string, allowed: boolean) {
  const player = hosted.value?.players.find((p) => p.id === playerId)
  const character = player?.entering?.character
  if (player) player.entering = null
  const connection = playerConnections.get(playerId)
  if (connection && character) send(connection, { type: 'enter', characterId: character.id, allowed })
}

/**
 * Gives the character a player brought a trait, takes one the GM gave back, or lifts a curse. The player's app makes
 * the change, and sends the character back: the GM's copy changes then. False: they're not connected.
 */
export function changeTrait(playerId: string, change: TraitChange, trait: EntryId<'traits'>): boolean {
  const player = hosted.value?.players.find((p) => p.id === playerId)
  const connection = playerConnections.get(playerId)
  if (!player?.characterId || !connection?.open) return false
  send(connection, { type: 'trait', change, characterId: player.characterId, trait })
  return true
}

/**
 * Gives the character a player brought something for their inventory, or takes it. As with traits, the player's app makes
 * the change. `who`: the character it came from or went to, or null for the GM. `count`: how many. False: they're not
 * connected.
 */
export function changeThing(playerId: string, change: ThingChange, thing: Thing, who: string | null = null, count = 1): boolean {
  const player = hosted.value?.players.find((p) => p.id === playerId)
  const connection = playerConnections.get(playerId)
  if (!player?.characterId || !connection?.open) return false
  send(connection, { type: 'thing', change, characterId: player.characterId, thing, count, who })
  return true
}

/** Gives the character a player brought experience for a fight, by proficiency. False: they're not connected. */
export function sendExperience(playerId: string, experience: Record<string, number>): boolean {
  const player = hosted.value?.players.find((p) => p.id === playerId)
  const connection = playerConnections.get(playerId)
  if (!player?.characterId || !connection?.open) return false
  send(connection, { type: 'experience', characterId: player.characterId, experience })
  return true
}

// Players see changes to the campaign's info (its name, the settings, the lore shown to them) as they happen.
watch(
  () => {
    const campaign = hosted.value ? useCampaigns().find(hosted.value.campaignId) : undefined
    return campaign ? JSON.stringify(campaignInfo(campaign)) : ''
  },
  (info) => {
    if (!info) return
    const campaign = JSON.parse(info) as CampaignInfo
    for (const connection of playerConnections.values()) send(connection, { type: 'campaign', campaign })
  },
)
