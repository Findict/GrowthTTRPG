import { Peer, type DataConnection } from 'peerjs'
import { reactive } from 'vue'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { readPlayInfo } from '@/logic/character/play'
import { withdrawShot } from '@/logic/encounters/fight'
import type { Names } from '@/logic/rulesets/rulesets'
import { isId } from '@/data/ids'
import type { EntryId } from '@/types'
import { sendDay } from './hostDay'
import { takeDowntimeAct } from './hostDowntime'
import { fightInfo, partyNow, passThing, passTreatment, sendAgain, takeAnswer, takePlayerStrike } from './hostFight'
import { hosted, playerConnections, type HostedLobby, type LobbyPlayer } from './hostState'
import {
  campaignInfo,
  describeError,
  ID_PREFIX,
  isCharacter,
  newLobbyCode,
  PEER_OPTIONS,
  PROTOCOL,
  send,
  type ToGm,
} from './protocol'
import { addRoll, characterName, followPlayer, openRolls } from './rolls'
import { forget, remember } from './session'

// Hosting a lobby, as the GM: opening and closing it, and what players' apps send. What comes of a message is in hostFight,
// hostDowntime and hostGiving.

let hostPeer: Peer | null = null

/** Opens a lobby for the campaign, under the code it had last time if it's free. */
export function hostLobby(campaignId: string) {
  closeLobby()
  const campaign = useCampaigns().find(campaignId)
  if (!campaign) return
  remember({ role: 'gm', campaignId })
  openUnder(campaignId, campaign.lobbyCode ?? newLobbyCode(), 0)
}

function openUnder(campaignId: string, code: string, tries: number) {
  const lobby = reactive<HostedLobby>({ campaignId, code, status: 'starting', error: '', players: [], attacks: {} })
  hosted.value = lobby
  openRolls(campaignId)
  const peer = new Peer(ID_PREFIX + code, PEER_OPTIONS)
  hostPeer = peer

  peer.on('open', () => {
    lobby.status = 'open'
    useCampaigns().update(campaignId, { lobbyCode: code })
  })
  peer.on('connection', (connection) => welcomePlayer(lobby, connection))
  peer.on('disconnected', () => {
    if (peer.destroyed || hostPeer !== peer) return
    lobby.status = 'reconnecting'
    setTimeout(() => {
      if (!peer.destroyed && hostPeer === peer) peer.reconnect()
    }, 2000)
  })
  peer.on('error', (error) => {
    if (hostPeer !== peer) return
    if (error.type === 'unavailable-id' && tries < 4) {
      // The code is taken. Right after a reload it can still be held for a moment: try it once more, then new ones.
      peer.destroy()
      setTimeout(() => {
        if (hostPeer === peer) openUnder(campaignId, tries === 0 ? code : newLobbyCode(), tries + 1)
      }, tries === 0 ? 3000 : 0)
      return
    }
    if (lobby.status === 'reconnecting') {
      setTimeout(() => {
        if (!peer.destroyed && hostPeer === peer) peer.reconnect()
      }, 5000)
      return
    }
    lobby.status = 'error'
    lobby.error = describeError(error, code)
  })
}

function welcomePlayer(lobby: HostedLobby, connection: DataConnection) {
  const id = connection.connectionId
  let player: LobbyPlayer | null = null

  connection.on('data', (data) => {
    const message = data as ToGm
    if (message?.type === 'hello') {
      if (message.protocol !== PROTOCOL) {
        send(connection, {
          type: 'refused',
          reason: "You and the GM have different versions of the app. Both reload it, and try again.",
        })
        setTimeout(() => connection.close(), 500)
        return
      }
      const name = String(message.player ?? '').trim().slice(0, 40) || 'Player'
      // Someone rejoining: their old row goes, also when it doesn't look disconnected yet.
      const was = lobby.players.find((p) => p.id === message.was && p.name === name)
      lobby.players = lobby.players.filter((p) => p !== was && (p.connected || p.name !== name))
      if (was) playerConnections.get(was.id)?.close()
      lobby.players.push({ id, name, connected: true, characterId: null, reroll: null, entering: null, play: null })
      player = lobby.players[lobby.players.length - 1]
      playerConnections.set(id, connection)
      const campaign = useCampaigns().find(lobby.campaignId)
      if (campaign) {
        send(connection, { type: 'welcome', protocol: PROTOCOL, campaign: campaignInfo(campaign) })
        send(connection, { type: 'fight', fight: fightInfo(campaign.fight) })
        send(connection, { type: 'party', party: partyNow(lobby, campaign) })
      }
    } else if (message?.type === 'character' && player) {
      if (message.character === null) {
        player.characterId = null
      } else if (isCharacter(message.character)) {
        useCampaigns().keepCopy(lobby.campaignId, message.character, player.name)
        const back = player.characterId !== message.character.id
        player.characterId = message.character.id
        if (back) {
          sendAgain(lobby, player)
          sendDay(lobby, player)
        }
      }
    } else if (message?.type === 'downtime' && player) {
      takeDowntimeAct(lobby, player, message.act)
    } else if (message?.type === 'reroll' && player) {
      const traits = Array.isArray(message.traits) ? message.traits : []
      player.reroll = traits.slice(0, 60).filter(isId) as EntryId<'traits'>[]
    } else if (message?.type === 'enter' && player && isCharacter(message.character)) {
      const names = Object.entries(message.names ?? {}).map(([id, name]) => [id, String(name).slice(0, 80)])
      player.entering = { character: message.character, names: Object.fromEntries(names) as Names }
    } else if (message?.type === 'play' && player) {
      player.play = readPlayInfo(message.play)
      followPlayer(lobby, player)
    } else if (message?.type === 'check' && player) {
      const who = characterName(lobby, player.characterId) || player.name
      addRoll(who, 'players', 'Check', String(message.text ?? '').slice(0, 300), message.passed === true)
    } else if (message?.type === 'answer' && player) {
      const attack = lobby.attacks[String(message.id)]
      if (attack?.playerId === player.id)
        takeAnswer(lobby, attack, message.answer === 'hit' || message.answer === 'defended' ? message.answer : null)
    } else if (message?.type === 'strike' && player) {
      takePlayerStrike(lobby, player, message)
    } else if (message?.type === 'strike-off' && player) {
      useCampaigns().changeFight(lobby.campaignId, (fight) => withdrawShot(fight, String(message.id)))
    } else if (message?.type === 'treat' && player) {
      passTreatment(lobby, player, message)
    } else if (message?.type === 'hand' && player) {
      passThing(lobby, player, message)
    }
  })

  const gone = () => {
    playerConnections.delete(id)
    if (!player) return
    const name = player.name
    // Already back on a new connection: this row isn't needed.
    if (lobby.players.some((p) => p.id !== id && p.connected && p.name === name))
      lobby.players = lobby.players.filter((p) => p.id !== id)
    else player.connected = false
  }
  connection.on('close', gone)
  connection.on('error', gone)
}

export function closeLobby() {
  forget('gm')
  const peer = hostPeer
  hostPeer = null
  playerConnections.clear()
  hosted.value = null
  peer?.destroy()
}
