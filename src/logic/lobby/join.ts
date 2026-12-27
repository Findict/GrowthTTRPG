import { Peer } from 'peerjs'
import { reactive, watch } from 'vue'
import { playInfo, type PlayInfo } from '@/logic/character/play'
import { useCharacters } from '@/logic/character/storage'
import { applyCampaignInfo, sendBrought, takeEnterAnswer } from './bringing'
import { readDowntimeInfo } from './joinDowntime'
import { broughtPlay, dropAttack, readParty, receiveAttack, takeDay, takeFight, takeHealthChange, takeResult } from './joinFight'
import { gmConnection, joined, setGmConnection, type JoinedLobby } from './joinState'
import {
  describeError,
  ID_PREFIX,
  isCharacter,
  PEER_OPTIONS,
  PROTOCOL,
  readCampaignInfo,
  send,
  type ToPlayer,
} from './protocol'
import { takeExperience, takeThingChange, takeTraitChange } from './receiving'
import { forget, remember } from './session'

// Joining a lobby, as a player: getting in, getting back in when the connection drops, and what the GM's app sends. What
// comes of a message is in bringing, receiving, joinFight and joinDowntime.

const { find: findCharacter } = useCharacters()

/** How long a player waits for the GM's lobby to answer. */
const JOIN_TIMEOUT_MS = 20000

/** A player whose connection drops joins again by itself: after 1 second, 3, and so on, then every 15, this long. */
const REJOIN_AFTER_MS = [1000, 3000, 5000, 10000, 15000]
const REJOIN_FOR_MS = 15 * 60 * 1000

let joinPeer: Peer | null = null

/** When the connection dropped, and how often it tried to join again since. */
let lostAt = 0
let rejoins = 0
let rejoinTimer: ReturnType<typeof setTimeout> | undefined

/** `last`: the same lobby as it was, when joining again. It stays on screen until the GM's app sends it as it is now. */
export function joinLobby(code: string, player: string, characterId: string | null = null, last: JoinedLobby | null = null) {
  disconnect()
  const lobby = reactive<JoinedLobby>({
    code,
    player,
    status: 'connecting',
    rejoining: last?.rejoining ?? false,
    connection: last?.connection ?? '',
    error: '',
    campaign: last?.campaign ?? readCampaignInfo(null),
    characterId,
    offers: last?.offers ?? [],
    downtime: last?.downtime ?? null,
    reroll: null,
    news: last?.news ?? [],
    asking: null,
    fight: last?.fight ?? null,
    party: last?.party ?? [],
    attacks: last?.attacks ?? [],
  })
  joined.value = lobby
  const peer = new Peer(PEER_OPTIONS)
  joinPeer = peer

  const fail = (status: 'error' | 'refused', text: string) => {
    clearTimeout(giveUp)
    lobby.status = status
    lobby.error = text
    if (joinPeer === peer) {
      joinPeer = null
      setGmConnection(null)
    }
    peer.destroy()
    if (status === 'refused') lobby.rejoining = false
    else if (lobby.rejoining) rejoinSoon(lobby)
  }
  const giveUp = setTimeout(() => {
    if (lobby.status === 'connecting')
      fail('error', "Couldn't reach the lobby. Check the code, and ask the GM whether the lobby is open.")
  }, JOIN_TIMEOUT_MS)

  peer.on('open', () => {
    const connection = peer.connect(ID_PREFIX + code, { reliable: true, serialization: 'json' })
    setGmConnection(connection)
    connection.on('open', () => send(connection, { type: 'hello', protocol: PROTOCOL, player, was: lobby.connection }))
    connection.on('data', (data) => {
      const message = data as ToPlayer
      if (message?.type === 'welcome') {
        clearTimeout(giveUp)
        lobby.status = 'joined'
        lobby.rejoining = false
        lobby.connection = connection.connectionId
        remember({ role: 'player', code, player, characterId: lobby.characterId })
        applyCampaignInfo(lobby, message.campaign)
        sendBrought()
      } else if (message?.type === 'campaign') {
        applyCampaignInfo(lobby, message.campaign)
      } else if (message?.type === 'refused') {
        fail('refused', String(message.reason ?? 'The GM refused.'))
      } else if (message?.type === 'offer' && isCharacter(message.character)) {
        lobby.offers.push({
          kind: message.kind === 'ready' ? 'ready' : 'copy',
          character: message.character,
          savedAt: String(message.savedAt ?? ''),
        })
      } else if (message?.type === 'downtime') {
        lobby.downtime = readDowntimeInfo(message.downtime)
      } else if (message?.type === 'reroll') {
        if (lobby.reroll === 'asked') lobby.reroll = message.allowed === true ? 'allowed' : 'refused'
      } else if (message?.type === 'trait') {
        takeTraitChange(lobby, message.change, String(message.characterId ?? ''), message.trait)
      } else if (message?.type === 'thing') {
        takeThingChange(lobby, message)
      } else if (message?.type === 'experience') {
        takeExperience(lobby, String(message.characterId ?? ''), message.experience)
      } else if (message?.type === 'enter') {
        takeEnterAnswer(lobby, String(message.characterId ?? ''), message.allowed === true)
      } else if (message?.type === 'fight') {
        takeFight(lobby, message.fight)
      } else if (message?.type === 'day') {
        takeDay(lobby, String(message.characterId ?? ''), String(message.day ?? ''))
      } else if (message?.type === 'party') {
        lobby.party = readParty(message.party)
      } else if (message?.type === 'strike') {
        takeResult(lobby, String(message.id), typeof message.result === 'string' ? message.result.slice(0, 200) : null)
      } else if (message?.type === 'health') {
        takeHealthChange(lobby, String(message.characterId ?? ''), message.change)
      } else if (message?.type === 'attack') {
        receiveAttack(lobby, message.attack)
      } else if (message?.type === 'attack-off') {
        dropAttack(lobby, String(message.id))
      }
    })
    connection.on('close', () => {
      if (gmConnection === connection && (lobby.status === 'joined' || lobby.status === 'connecting')) {
        clearTimeout(giveUp)
        if (lobby.status === 'joined') keepTrying(lobby)
        if (lobby.rejoining) rejoinSoon(lobby)
        else lobby.status = 'lost'
      }
    })
  })
  peer.on('error', (error) => {
    // Once in, losing the connection service doesn't matter: the connection to the GM is direct.
    if (lobby.status === 'joined' && error.type !== 'peer-unavailable') return
    if (lobby.status === 'connecting') fail('error', describeError(error, code))
  })
}

/** Joins again with the same code, name and character, e.g. after the connection dropped. */
export function rejoinLobby() {
  const lobby = joined.value
  if (!lobby) return
  keepTrying(lobby)
  joinLobby(lobby.code, lobby.player, lobby.characterId, lobby)
}

/** From now, it joins again by itself until it's in, or the time is up. */
export function keepTrying(lobby: JoinedLobby) {
  lobby.rejoining = true
  lostAt = Date.now()
  rejoins = 0
}

/** Not in: the next try, unless it's been too long. */
function rejoinSoon(lobby: JoinedLobby) {
  // They left meanwhile, or are joining again already.
  if (joined.value !== lobby) return
  lobby.status = 'lost'
  lobby.error = ''
  clearTimeout(rejoinTimer)
  if (Date.now() - lostAt > REJOIN_FOR_MS) {
    lobby.rejoining = false
    return
  }
  const wait = REJOIN_AFTER_MS[Math.min(rejoins, REJOIN_AFTER_MS.length - 1)]
  rejoins += 1
  rejoinTimer = setTimeout(() => joinLobby(lobby.code, lobby.player, lobby.characterId, lobby), wait)
}

/** Back on screen, e.g. a phone that was locked, or back online: no need to wait for the next try. */
function rejoinNow() {
  if (joined.value?.status === 'lost' && document.visibilityState === 'visible') rejoinLobby()
}
document.addEventListener('visibilitychange', rejoinNow)
window.addEventListener('online', rejoinNow)

export function leaveLobby() {
  forget('player')
  disconnect()
}

function disconnect() {
  clearTimeout(rejoinTimer)
  const peer = joinPeer
  const connection = gmConnection
  joinPeer = null
  setGmConnection(null)
  connection?.close()
  joined.value = null
  peer?.destroy()
}

// Every change to the character brought goes to the GM.
watch(
  () => (joined.value?.characterId ? findCharacter(joined.value.characterId) : undefined),
  () => sendBrought(),
  { deep: true },
)

// The GM sees how the character brought is doing, as it changes: health, dice, charge and what they used.
watch(
  () => {
    const lobby = joined.value
    if (lobby?.status !== 'joined') return ''
    const brought = broughtPlay(lobby)
    return JSON.stringify(brought && playInfo(brought.character, brought.sheet))
  },
  (play) => {
    if (play && gmConnection) send(gmConnection, { type: 'play', play: JSON.parse(play) as PlayInfo | null })
  },
)
