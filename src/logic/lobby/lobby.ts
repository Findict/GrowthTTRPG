import { Peer, type DataConnection, type PeerError } from 'peerjs'
import { reactive, ref, watch } from 'vue'
import { checkedSettings, LORE_KINDS, sharedLore, useCampaigns, type Campaign, type SharedLore } from '@/logic/campaign/campaigns'
import { computeSheet, copyCharacter, freshCopy, isInPlay, newId } from '@/logic/character/character'
import {
  applyAct,
  downtimeInfo,
  partyMember,
  type DowntimeAct,
  type DowntimeInfo,
  type PartyMember,
} from '@/logic/downtime/downtime'
import { findHomebrew, forPlayers, keepReceived, toHomebrew, type Homebrew } from '@/logic/homebrew/homebrew'
import { describeRemoved, fitFor, rulesetDatasetId, rulesetFor, useRulesets, type Ruleset } from '@/logic/rulesets/rulesets'
import { useCharacters } from '@/logic/character/storage'
import type { TraitRules } from '@/logic/rulesets/traitRules'
import { findTrait, isCurse } from '@/data/traits'
import type { Character } from '@/types'

// GM mode: lobbies, browser to browser (WebRTC, through PeerJS).
// The GM's browser hosts the lobby under a short code, and players' browsers connect to it directly. The free public
// PeerJS server (0.peerjs.com) only introduces the browsers to each other; after that, everything goes straight
// between them. To use another PeerJS server, change PEER_OPTIONS.

/** Raise when the messages change: a player and a GM on different versions can't play together. */
const PROTOCOL = 6

/** The public PeerJS server by default. Another one: { host: 'peer.example.com', port: 443, secure: true }. */
const PEER_OPTIONS = { debug: 1 }

/** Every lobby's id on the PeerJS server starts with this, so codes don't clash with other apps. */
const ID_PREFIX = 'growth-lobby-'

/** No 0, O, 1 or I: easy to read out loud and to type. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 5

/** How long a player waits for the GM's lobby to answer. */
const JOIN_TIMEOUT_MS = 20000

export function newLobbyCode(): string {
  const random = crypto.getRandomValues(new Uint32Array(CODE_LENGTH))
  return Array.from(random, (n) => CODE_LETTERS[n % CODE_LETTERS.length]).join('')
}

/** "abc-de" → "ABCDE" */
export function normalizeCode(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function isLobbyCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((letter) => CODE_LETTERS.includes(letter))
}

/** The address that opens the app on the join screen, with the code filled in. */
export function joinLink(code: string): string {
  return `${location.origin}${location.pathname}?join=${code}`
}

// ---------- Messages ----------

/** From a player to the GM. */
type ToGm =
  | { type: 'hello'; protocol: number; player: string }
  /** The character they bring, sent again on every change. Null: none (yet). */
  | { type: 'character'; character: Character | null }
  /** Something they did in the downtime going on, with the character they brought. */
  | { type: 'downtime'; act: DowntimeAct }
  /** Asking the GM for a new draw of traits, for a character they're making: the traits they drew. */
  | { type: 'reroll'; traits: string[] }
  /** Asking the GM to bring a character made with other rules, or in play in another campaign: an in-play copy. */
  | { type: 'enter'; character: Character }

/** What players see of the campaign. Sent when they join, and again whenever it changes. */
interface SentInfo {
  id: string
  name: string
  description: string
  /** Players may bring their own characters and make new ones. */
  ownCharacters: boolean
  /** For making characters: see CampaignSettings. */
  startingLevels: number
  traits: TraitRules
  /** The campaign's homebrew dataset, but for its creatures and personalities: players' characters are made with it. */
  homebrew: Homebrew | null
  /** The lore entries the GM shows players: their encyclopedia. */
  lore: SharedLore[]
}

/** The campaign, as players see it, with its ruleset: worked out from the settings and the homebrew sent. */
export interface CampaignInfo extends SentInfo {
  ruleset: Ruleset
}

/** A character the GM sends: their copy of one, to help the player recover it, or a ready-to-go one. */
export type OfferKind = 'copy' | 'ready'

/** From the GM to a player. */
type ToPlayer =
  | { type: 'welcome'; protocol: number; campaign: SentInfo }
  | { type: 'campaign'; campaign: SentInfo }
  | { type: 'refused'; reason: string }
  | { type: 'offer'; kind: OfferKind; character: Character; savedAt: string }
  /** The downtime going on, as they see it; null when there's none. Sent again on every change. */
  | { type: 'downtime'; downtime: DowntimeInfo | null }
  /** The GM's answer to a reroll: they may draw their traits again, or not. */
  | { type: 'reroll'; allowed: boolean }
  /** The GM gives a character a trait, takes one they gave away again, or lifts a curse. */
  | { type: 'trait'; change: TraitChange; characterId: string; trait: string }
  /** The GM's answer to bringing a character made with other rules: allowed, the player gets an in-play copy. */
  | { type: 'enter'; characterId: string; allowed: boolean }

/** Giving a trait, taking one the GM gave back, or lifting a curse. */
export type TraitChange = 'give' | 'take' | 'lift'

function campaignInfo(campaign: Campaign): SentInfo {
  return {
    id: campaign.id,
    name: campaign.name,
    description: campaign.description,
    ownCharacters: campaign.settings.ownCharacters,
    startingLevels: campaign.settings.startingLevels,
    traits: campaign.settings.traits,
    homebrew: forPlayers(findHomebrew(campaign.settings.homebrew)),
    lore: sharedLore(campaign),
  }
}

/** A campaign's info from the GM, checked: it comes from another browser. */
function readCampaignInfo(value: unknown): CampaignInfo {
  const info = (value ?? {}) as Partial<CampaignInfo>
  const kinds = LORE_KINDS.map((k) => k.kind as string)
  const lore = Array.isArray(info.lore) ? info.lore : []
  const { ownCharacters, startingLevels, traits } = info
  const settings = checkedSettings({ ownCharacters, startingLevels, traits })
  const name = String(info.name ?? '')
  const homebrew = toHomebrew(info.homebrew)
  return {
    id: String(info.id ?? ''),
    name,
    description: String(info.description ?? ''),
    ownCharacters: settings.ownCharacters,
    startingLevels: settings.startingLevels,
    traits: settings.traits,
    homebrew,
    ruleset: rulesetFor(name, settings, homebrew),
    lore: lore
      .filter((entry) => typeof entry === 'object' && entry !== null)
      .map((entry) => ({
        id: String(entry.id ?? ''),
        kind: kinds.includes(entry.kind) ? entry.kind : 'other',
        name: String(entry.name ?? ''),
        text: String(entry.text ?? ''),
      })),
  }
}

/** Enough of a character to show it. Messages come from other people's browsers, so they're checked. */
function isCharacter(value: unknown): value is Character {
  const c = value as Partial<Character> | null
  return (
    typeof c === 'object' &&
    c !== null &&
    typeof c.id === 'string' &&
    typeof c.name === 'string' &&
    Array.isArray(c.traits) &&
    Array.isArray(c.dice)
  )
}

/** A plain copy: Vue's reactive wrappers don't go over the wire. */
function send(connection: DataConnection, message: ToGm | ToPlayer) {
  if (connection.open) void connection.send(JSON.parse(JSON.stringify(message)))
}

/** What went wrong, for people. */
function describeError(error: PeerError<string>, code: string): string {
  switch (error.type) {
    case 'peer-unavailable':
      return `There's no open lobby with the code ${code}. Check the code, and ask the GM whether the lobby is open.`
    case 'browser-incompatible':
      return "This browser can't make direct connections. Try a recent Chrome, Firefox, Edge or Safari."
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
    case 'disconnected':
    case 'ssl-unavailable':
      return "Can't reach the connection service (0.peerjs.com). Check the internet connection, and try again."
    default:
      return `Something went wrong with the connection (${error.type}). Try again.`
  }
}

// ---------- Hosting: the GM ----------

export interface LobbyPlayer {
  /** One per connection: a player who rejoins gets a new one. */
  id: string
  name: string
  connected: boolean
  /** The character they brought. The GM's copy is kept in the campaign. */
  characterId: string | null
  /** Asking for a new draw of traits: the traits they drew. Null: not asking. */
  reroll: string[] | null
  /** Asking to bring a character made with other rules, or in play in another campaign. Null: not asking. */
  entering: Character | null
}

export interface HostedLobby {
  campaignId: string
  code: string
  /** Reconnecting: lost the connection service for now. Players already in stay connected. */
  status: 'starting' | 'open' | 'reconnecting' | 'error'
  error: string
  players: LobbyPlayer[]
}

/** The lobby this browser hosts, as the GM. One at a time. */
export const hosted = ref<HostedLobby | null>(null)

let hostPeer: Peer | null = null
const playerConnections = new Map<string, DataConnection>()

/** Opens a lobby for the campaign, under the code it had last time if it's free. */
export function hostLobby(campaignId: string) {
  closeLobby()
  const campaign = useCampaigns().find(campaignId)
  if (!campaign) return
  remember({ role: 'gm', campaignId })
  openUnder(campaignId, campaign.lobbyCode ?? newLobbyCode(), 0)
}

function openUnder(campaignId: string, code: string, tries: number) {
  const lobby = reactive<HostedLobby>({ campaignId, code, status: 'starting', error: '', players: [] })
  hosted.value = lobby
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
      // Someone rejoining: their old, disconnected row goes.
      lobby.players = lobby.players.filter((p) => p.connected || p.name !== name)
      lobby.players.push({ id, name, connected: true, characterId: null, reroll: null, entering: null })
      player = lobby.players[lobby.players.length - 1]
      playerConnections.set(id, connection)
      const campaign = useCampaigns().find(lobby.campaignId)
      if (campaign) send(connection, { type: 'welcome', protocol: PROTOCOL, campaign: campaignInfo(campaign) })
    } else if (message?.type === 'character' && player) {
      if (message.character === null) {
        player.characterId = null
      } else if (isCharacter(message.character)) {
        useCampaigns().keepCopy(lobby.campaignId, message.character, player.name)
        player.characterId = message.character.id
      }
    } else if (message?.type === 'downtime' && player) {
      takeDowntimeAct(lobby, player, message.act)
    } else if (message?.type === 'reroll' && player) {
      const traits = Array.isArray(message.traits) ? message.traits : []
      player.reroll = traits.slice(0, 60).map((name) => String(name).slice(0, 80))
    } else if (message?.type === 'enter' && player && isCharacter(message.character)) {
      player.entering = message.character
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
  const character = player?.entering
  if (player) player.entering = null
  const connection = playerConnections.get(playerId)
  if (connection && character) send(connection, { type: 'enter', characterId: character.id, allowed })
}

/**
 * Gives the character a player brought a trait, takes one the GM gave back, or lifts a curse. The player's app makes
 * the change, and sends the character back: the GM's copy changes then. False: they're not connected.
 */
export function changeTrait(playerId: string, change: TraitChange, trait: string): boolean {
  const player = hosted.value?.players.find((p) => p.id === playerId)
  const connection = playerConnections.get(playerId)
  if (!player?.characterId || !connection?.open) return false
  send(connection, { type: 'trait', change, characterId: player.characterId, trait })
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

// ---------- Downtime, as the GM ----------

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
function takeDowntimeAct(lobby: HostedLobby, player: LobbyPlayer, act: DowntimeAct) {
  const campaigns = useCampaigns()
  const campaign = campaigns.find(lobby.campaignId)
  const characterId = player.characterId
  if (!campaign?.downtime.running || !characterId || typeof act !== 'object' || act === null) return
  const character = campaign.characters.find((copy) => copy.character.id === characterId)?.character
  const who = { id: characterId, name: character?.name || player.name }
  const party = downtimeParty(lobby, campaign)
  let done = false
  campaigns.changeDowntime(campaign.id, (downtime) => {
    done = applyAct(downtime, who, act, party, newId)
  })
  const connection = playerConnections.get(player.id)
  if (!done && connection) {
    send(connection, { type: 'downtime', downtime: downtimeInfo(campaign.downtime, characterId, party) })
  }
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

export function closeLobby() {
  forget('gm')
  const peer = hostPeer
  hostPeer = null
  playerConnections.clear()
  hosted.value = null
  peer?.destroy()
}

// ---------- Joining: a player ----------

export interface JoinedLobby {
  code: string
  player: string
  /** Lost: the connection to the GM dropped. Refused: the GM's app said no, see `error`. */
  status: 'connecting' | 'joined' | 'lost' | 'refused' | 'error'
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
}

/** The lobby this browser joined, as a player. One at a time. */
export const joined = ref<JoinedLobby | null>(null)

let joinPeer: Peer | null = null
let gmConnection: DataConnection | null = null

const { find: findCharacter, save: saveCharacter, characters } = useCharacters()

export function joinLobby(code: string, player: string, characterId: string | null = null) {
  disconnect()
  const lobby = reactive<JoinedLobby>({
    code,
    player,
    status: 'connecting',
    error: '',
    campaign: readCampaignInfo(null),
    characterId,
    offers: [],
    downtime: null,
    reroll: null,
    news: [],
    asking: null,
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
      gmConnection = null
    }
    peer.destroy()
  }
  const giveUp = setTimeout(() => {
    if (lobby.status === 'connecting')
      fail('error', "Couldn't reach the lobby. Check the code, and ask the GM whether the lobby is open.")
  }, JOIN_TIMEOUT_MS)

  peer.on('open', () => {
    const connection = peer.connect(ID_PREFIX + code, { reliable: true, serialization: 'json' })
    gmConnection = connection
    connection.on('open', () => send(connection, { type: 'hello', protocol: PROTOCOL, player }))
    connection.on('data', (data) => {
      const message = data as ToPlayer
      if (message?.type === 'welcome') {
        clearTimeout(giveUp)
        lobby.status = 'joined'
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
        takeTraitChange(lobby, message.change, String(message.characterId ?? ''), String(message.trait ?? ''))
      } else if (message?.type === 'enter') {
        takeEnterAnswer(lobby, String(message.characterId ?? ''), message.allowed === true)
      }
    })
    connection.on('close', () => {
      if (gmConnection === connection && (lobby.status === 'joined' || lobby.status === 'connecting')) {
        clearTimeout(giveUp)
        lobby.status = 'lost'
      }
    })
  })
  peer.on('error', (error) => {
    // Once in, losing the connection service doesn't matter: the connection to the GM is direct.
    if (lobby.status === 'joined' && error.type !== 'peer-unavailable') return
    if (lobby.status === 'connecting') fail('error', describeError(error, code))
  })
}

/** The campaign's info from the GM. A character the campaign doesn't allow any more isn't brought. */
function applyCampaignInfo(lobby: JoinedLobby, info: unknown) {
  lobby.campaign = readCampaignInfo(info)
  const campaign = lobby.campaign
  // Kept, so the characters made for this campaign show right after the lobby closes too.
  if (campaign.homebrew) keepReceived(campaign.homebrew)
  // And its ruleset, to make characters for it at home. One it had before stays while drafts were made with it.
  const used = (hash: string) => characters.value.some((c) => !isInPlay(c) && c.ruleset === hash)
  if (campaign.id) useRulesets().add(campaign.ruleset, campaign.name, campaign.id, used)
  // The characters in play in it carry its name: as it is now.
  for (const character of characters.value) {
    if (character.campaign?.id === campaign.id && character.campaign.name !== campaign.name)
      saveCharacter({ ...character, campaign: { id: campaign.id, name: campaign.name } })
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

/** Joins again with the same code, name and character, e.g. after the connection dropped. */
export function rejoinLobby() {
  const lobby = joined.value
  if (lobby) joinLobby(lobby.code, lobby.player, lobby.characterId)
}

export function leaveLobby() {
  forget('player')
  disconnect()
}

function disconnect() {
  const peer = joinPeer
  joinPeer = null
  gmConnection?.close()
  gmConnection = null
  joined.value = null
  peer?.destroy()
}

/** Brings a character in play in the campaign to the lobby: the GM sees it, and every change to it. */
export function bringCharacter(id: string | null) {
  const lobby = joined.value
  if (!lobby) return
  lobby.characterId = id
  remember({ role: 'player', code: lobby.code, player: lobby.player, characterId: id })
  sendBrought()
}

/**
 * A copy of a character, in play in the campaign and following its rules from now on: made from a draft, or one the
 * GM let in. With the campaign's data, and a new id.
 */
function inPlayCopy(character: Character, campaign: CampaignInfo): Character {
  const now = new Date().toISOString()
  const copy: Character = {
    ...copyCharacter(character),
    id: newId(),
    ruleset: campaign.ruleset.hash,
    campaign: { id: campaign.id, name: campaign.name },
    createdAt: now,
    updatedAt: now,
  }
  if (campaign.homebrew) copy.homebrew = campaign.homebrew.id
  else delete copy.homebrew
  return copy
}

/**
 * Brings a copy of a draft made with the campaign's rules: in play there from now on. The draft stays as it was, to
 * use again. Returns the copy's id, or null if it can't be.
 */
export function bringCopy(draftId: string): string | null {
  const lobby = joined.value
  const draft = findCharacter(draftId)
  if (!lobby || !draft || !canCopy(draft)) return null
  const copy = inPlayCopy(freshCopy(draft), lobby.campaign)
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
  send(gmConnection, { type: 'enter', character })
  lobby.asking = characterId
  return true
}

/**
 * The GM's answer to bringing a character. Allowed: a copy of it is made, in play in this campaign, without what the
 * campaign doesn't have, and brought. The character itself stays as it was.
 */
function takeEnterAnswer(lobby: JoinedLobby, characterId: string, allowed: boolean) {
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

function sendBrought() {
  const lobby = joined.value
  if (!lobby || lobby.status !== 'joined' || !gmConnection) return
  const character = lobby.characterId ? findCharacter(lobby.characterId) : undefined
  send(gmConnection, { type: 'character', character: character ?? null })
}

// Every change to the character brought goes to the GM.
watch(
  () => (joined.value?.characterId ? findCharacter(joined.value.characterId) : undefined),
  () => sendBrought(),
  { deep: true },
)

/**
 * Saves a character the GM sent on this device. A copy replaces the character with the same id, if there is one,
 * and is brought if nothing is. A ready-to-go one is new, and is brought.
 */
export function acceptOffer(index: number) {
  const lobby = joined.value
  const offer = lobby?.offers[index]
  if (!lobby || !offer) return
  saveCharacter(offer.character)
  lobby.offers.splice(index, 1)
  if (offer.kind === 'ready' || !lobby.characterId) bringCharacter(offer.character.id)
}

export function declineOffer(index: number) {
  joined.value?.offers.splice(index, 1)
}

/** A trait the GM gave, took back or lifted (a curse): changed on the character, and they're told. */
function takeTraitChange(lobby: JoinedLobby, change: unknown, characterId: string, trait: string) {
  const character = findCharacter(characterId)
  if (!character || !trait || (change !== 'give' && change !== 'take' && change !== 'lift')) return
  const has = character.traits.includes(trait)
  if (change === 'give' ? has : !has) return
  const given = character.givenTraits ?? []
  const name = character.name || 'your character'
  if (change === 'give') {
    saveCharacter({ ...character, traits: [...character.traits, trait], givenTraits: [...given, trait] })
    const curse = findTrait(trait)
    lobby.news.push(curse && isCurse(curse) ? `Your GM put the curse ${trait} on ${name}.` : `Your GM gave ${name} the trait ${trait}.`)
  } else {
    const without = (names: string[]) => names.filter((n) => n !== trait)
    saveCharacter({ ...character, traits: without(character.traits), givenTraits: without(given) })
    lobby.news.push(change === 'lift' ? `Your GM lifted the curse ${trait} from ${name}.` : `Your GM took the trait ${trait} from ${name}.`)
  }
}

export function dismissNews(index: number) {
  joined.value?.news.splice(index, 1)
}

/** Asks the GM for a new draw of traits, showing them the traits drawn. False: not connected. */
export function askReroll(traits: string[]): boolean {
  const lobby = joined.value
  if (!lobby || lobby.status !== 'joined' || !gmConnection?.open) return false
  send(gmConnection, { type: 'reroll', traits })
  lobby.reroll = 'asked'
  return true
}

/** The reroll the GM allowed is used, or the answer is read: back to not asking. */
export function clearReroll() {
  if (joined.value) joined.value.reroll = null
}

/** The downtime from the GM: the parts players need, checked, since it comes from another browser. */
function readDowntimeInfo(value: unknown): DowntimeInfo | null {
  const info = value as Partial<DowntimeInfo> | null
  if (typeof info !== 'object' || info === null || typeof info.id !== 'string') return null
  const list = <T>(items: unknown) => (Array.isArray(items) ? (items as T[]) : [])
  return {
    id: info.id,
    name: String(info.name ?? ''),
    units: Number(info.units) || 0,
    characterId: typeof info.characterId === 'string' ? info.characterId : null,
    left: Number(info.left) || 0,
    places: list(info.places),
    studies: list(info.studies),
    party: list(info.party),
    tutoring: list(info.tutoring),
    care: list(info.care),
    log: list(info.log),
  }
}

/** Sends the GM something the player did in the downtime. False: not connected. */
export function sendDowntimeAct(act: DowntimeAct): boolean {
  const lobby = joined.value
  if (!lobby || lobby.status !== 'joined' || !gmConnection?.open) return false
  send(gmConnection, { type: 'downtime', act })
  return true
}

// ---------- After a reload ----------
// This tab's lobby, kept for the tab only (sessionStorage): a reload opens or joins it again, so a reload mid-game
// doesn't drop everyone. A player's lobby is kept once they're in. Leaving or closing the lobby forgets it.

type Session =
  | { role: 'gm'; campaignId: string }
  | { role: 'player'; code: string; player: string; characterId: string | null }

const SESSION_KEY = 'growth.lobby-session'

function remember(session: Session) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

function forget(role: Session['role']) {
  if (readSession()?.role === role) sessionStorage.removeItem(SESSION_KEY)
}

function readSession(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as Session | null
    return session?.role === 'gm' || session?.role === 'player' ? session : null
  } catch {
    return null
  }
}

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
  }
  return session
}
