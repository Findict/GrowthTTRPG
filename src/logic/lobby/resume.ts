import { useCampaigns } from '@/logic/campaign/campaigns'
import { useCharacters } from '@/logic/character/storage'
import { hostLobby } from './host'
import { joinLobby, keepTrying } from './join'
import { joined } from './joinState'
import { readSession, type Session } from './session'

const { find: findCharacter } = useCharacters()

/** Opens or joins this tab's lobby again, after a reload. Returns what it did. With a code (from a join link): only that lobby. */
export function resumeLobby(onlyCode = ''): Session | null {
  const session = readSession()
  if (onlyCode && (session?.role !== 'player' || session.code !== onlyCode)) return null
  if (session?.role === 'gm') {
    if (!useCampaigns().find(session.campaignId)) return null
    hostLobby(session.campaignId)
  } else if (session?.role === 'player') {
    const characterId = session.characterId && findCharacter(session.characterId) ? session.characterId : null
    joinLobby(session.code, session.player, characterId)
    if (joined.value) keepTrying(joined.value)
  }
  return session
}
