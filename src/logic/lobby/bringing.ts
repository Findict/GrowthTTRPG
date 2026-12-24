import { copyCharacter, freshCopy, isInPlay, newId } from '@/logic/character/character'
import { startingInventory } from '@/logic/character/inventory'
import { keepReceived, mergedData } from '@/logic/homebrew/homebrew'
import { describeRemoved, fitFor, namesIn, rulesetDatasetId, useRulesets } from '@/logic/rulesets/rulesets'
import { useCharacters } from '@/logic/character/storage'
import type { Character } from '@/types'
import { joinTurn } from './joinFight'
import { gmConnection, joined, type JoinedLobby } from './joinState'
import { readCampaignInfo, send, type CampaignInfo } from './protocol'
import { remember } from './session'

// Which characters a player can bring to the campaign joined, and bringing one.

const { find: findCharacter, save: saveCharacter, characters } = useCharacters()

/** The campaign's info from the GM. A character the campaign doesn't allow any more isn't brought. */
export function applyCampaignInfo(lobby: JoinedLobby, info: unknown) {
  lobby.campaign = readCampaignInfo(info)
  const campaign = lobby.campaign
  // Kept, so the characters made for this campaign show right after the lobby closes too.
  if (campaign.homebrew) keepReceived(campaign.homebrew)
  // And its ruleset, to make characters for it at home. One it had before stays while drafts were made with it.
  const used = (hash: string) => characters.value.some((c) => !isInPlay(c) && c.ruleset === hash)
  if (campaign.id) useRulesets().add(campaign.ruleset, campaign.name, campaign.id, used)
  // The characters in play in it carry its name and use its homebrew: as they are now.
  for (const character of characters.value) {
    if (character.campaign?.id !== campaign.id) continue
    if (character.campaign.name !== campaign.name || character.homebrew !== campaign.homebrew?.id)
      saveCharacter(withCampaign(character, campaign))
  }
  const brought = lobby.characterId ? findCharacter(lobby.characterId) : undefined
  if (brought && !canBring(brought)) bringCharacter(null)
}

/**
 * Whether a character can be brought to the lobby joined, as it is: one in play in this campaign (made or brought
 * there, or given by its GM). A draft never is: a copy of it is (see canCopy).
 */
export function canBring(character: Character): boolean {
  const lobby = joined.value
  if (!lobby) return true
  return character.campaign?.id === lobby.campaign.id
}

/**
 * A draft made with the campaign's ruleset, when players can bring their own: a copy of it can be brought, or a new
 * character made starting from it.
 */
export function canCopy(character: Character): boolean {
  const campaign = joined.value?.campaign
  return !!campaign?.ownCharacters && !isInPlay(character) && character.ruleset === campaign.ruleset.hash
}

/**
 * A character the GM can let in, when players can bring their own: a draft made with other rules, or one in play in
 * another campaign. Then the player gets a copy of it, in play in this campaign.
 */
export function mustAsk(character: Character): boolean {
  const lobby = joined.value
  return !!lobby && lobby.campaign.ownCharacters && !canBring(character) && !canCopy(character)
}

/** Brings a character in play in the campaign to the lobby: the GM sees it, and every change to it. */
export function bringCharacter(id: string | null) {
  const lobby = joined.value
  if (!lobby) return
  lobby.characterId = id
  lobby.attacks = []
  remember({ role: 'player', code: lobby.code, player: lobby.player, characterId: id })
  joinTurn(lobby)
  sendBrought()
}

/**
 * The character, in play in the campaign: with its name as it is now, and the data it uses. One that wasn't in play yet
 * gets what it starts with.
 */
export function withCampaign(character: Character, campaign: CampaignInfo): Character {
  const updated: Character = { ...character, campaign: { id: campaign.id, name: campaign.name } }
  updated.inventory ??= startingInventory(updated, mergedData(campaign.homebrew))
  if (campaign.homebrew) updated.homebrew = campaign.homebrew.id
  else delete updated.homebrew
  return updated
}

/**
 * A copy of a character, in play in the campaign and following its rules from now on: made from a draft, or one the
 * GM let in. With the campaign's data, and a new id.
 */
function inPlayCopy(character: Character, campaign: CampaignInfo): Character {
  const now = new Date().toISOString()
  return withCampaign(
    { ...copyCharacter(character), id: newId(), ruleset: campaign.ruleset.hash, createdAt: now, updatedAt: now },
    campaign,
  )
}

/**
 * Brings a copy of a draft made with the campaign's rules: in play there from now on. The draft stays as it was, to
 * use again. Returns the copy's id, or null if it can't be.
 */
export function bringCopy(draftId: string): string | null {
  const lobby = joined.value
  const draft = findCharacter(draftId)
  if (!lobby || !draft || !canCopy(draft)) return null
  // The campaign has all it needs, but maybe under other ids: its rules are the same, not where they came from.
  const { character } = fitFor(freshCopy(draft), lobby.campaign.homebrew)
  const copy = inPlayCopy(character, lobby.campaign)
  saveCharacter(copy)
  bringCharacter(copy.id)
  return copy.id
}

/**
 * A character made in the lobby is kept as a draft too: to make more like it, or to bring a copy of to a campaign
 * with the same rules. With the ruleset's data, not the campaign's.
 */
export function keepDraft(character: Character) {
  const campaign = joined.value?.campaign
  if (!campaign) return
  const draft = freshCopy(character)
  draft.ruleset = campaign.ruleset.hash
  const homebrew = rulesetDatasetId(campaign.ruleset)
  if (homebrew) draft.homebrew = homebrew
  else delete draft.homebrew
  saveCharacter(draft)
}

/**
 * Asks the GM to bring a character made with other rules, or in play in another campaign. False: not connected.
 */
export function askToBring(characterId: string): boolean {
  const lobby = joined.value
  const character = findCharacter(characterId)
  if (!lobby || lobby.status !== 'joined' || !gmConnection?.open || !character) return false
  send(gmConnection, { type: 'enter', character, names: namesIn(character) })
  lobby.asking = characterId
  return true
}

/**
 * The GM's answer to bringing a character. Allowed: a copy of it is made, in play in this campaign, without what the
 * campaign doesn't have, and brought. The character itself stays as it was.
 */
export function takeEnterAnswer(lobby: JoinedLobby, characterId: string, allowed: boolean) {
  if (lobby.asking !== characterId) return
  lobby.asking = null
  const original = findCharacter(characterId)
  if (!original) return
  const name = original.name || 'your character'
  if (!allowed) {
    lobby.news.push(`Your GM said no to bringing ${name}.`)
    return
  }
  const campaign = lobby.campaign
  const { character, removed } = fitFor(original, campaign.homebrew)
  // Fitted to the campaign, the copy follows its rules from now on: as one the GM made for it does.
  const copy = inPlayCopy(character, campaign)
  saveCharacter(copy)
  bringCharacter(copy.id)
  const taken = describeRemoved(removed)
  lobby.news.push(
    `Your GM let ${name} in: a copy is now in play in ${campaign.name || 'this campaign'}, and the ${name} you had stays as it was.` +
      (taken ? ` Taken off the copy, as the campaign doesn't have them: ${taken}.` : ''),
  )
}

export function sendBrought() {
  const lobby = joined.value
  if (!lobby || lobby.status !== 'joined' || !gmConnection) return
  const character = lobby.characterId ? findCharacter(lobby.characterId) : undefined
  send(gmConnection, { type: 'character', character: character ?? null })
}
