import { Peer, type DataConnection, type PeerError } from 'peerjs'
import { computed, reactive, ref, watch } from 'vue'
import {
  campaignHomebrew,
  checkedSettings,
  LORE_KINDS,
  sharedLore,
  useCampaigns,
  type Campaign,
  type SharedLore,
} from '@/logic/campaign/campaigns'
import { computeSheet, copyCharacter, freshCopy, isInPlay, newId } from '@/logic/character/character'
import { addThing, describeThing, hasThing, readThing, startingInventory, takeThing } from '@/logic/character/inventory'
import { unspentOf } from '@/logic/character/paying'
import {
  applyHealthChange,
  beginTurn,
  combatOver,
  endTurns,
  newMark,
  playInfo,
  readFightTurn,
  readPlayInfo,
  readStrike,
  record,
  sameTurn,
  startTurn,
  takeAttack,
  undoLast,
  usePlay,
  type FightTurn,
  type HealthChange,
  type Play,
  type PlayInfo,
  type Strike,
  type TurnEntry,
} from '@/logic/character/play'
import { stateOf, type ConditionState } from '@/logic/character/wounds'
import {
  applyAct,
  downtimeInfo,
  partyMember,
  thingFound,
  type DowntimeAct,
  type DowntimeInfo,
  type PartyMember,
} from '@/logic/downtime/downtime'
import {
  enemySide,
  inFight,
  receiveShot,
  setInitiative,
  stateOfEnemy,
  undoInitiative,
  winInitiative,
  withdrawShot,
  type EnemyEntry,
  type Fight,
} from '@/logic/encounters/fight'
import { settle, type Initiative, type Side, type SideState } from '@/logic/encounters/initiative'
import { forPlayers, keepReceived, mergedData, nameOf, toUsedHomebrew, type UsedHomebrew } from '@/logic/homebrew/homebrew'
import {
  describeRemoved,
  fitFor,
  namesIn,
  rulesetDatasetId,
  rulesetFor,
  useRulesets,
  type Names,
  type Ruleset,
} from '@/logic/rulesets/rulesets'
import { useCharacters } from '@/logic/character/storage'
import type { TraitRules } from '@/logic/rulesets/traitRules'
import { isId } from '@/data/ids'
import { isCurse } from '@/data/traits'
import type { Character, CharacterSheet, EntryId, Thing } from '@/types'

// GM mode: lobbies, browser to browser (WebRTC, through PeerJS).
// The GM's browser hosts the lobby under a short code, and players' browsers connect to it directly. The free public
// PeerJS server (0.peerjs.com) only introduces the browsers to each other; after that, everything goes straight
// between them. To use another PeerJS server, change PEER_OPTIONS.

/** Raise when the messages change: a player and a GM on different versions can't play together. */
const PROTOCOL = 11

/** The public PeerJS server by default. Another one: { host: 'peer.example.com', port: 443, secure: true }. */
const PEER_OPTIONS = { debug: 1 }

/** Every lobby's id on the PeerJS server starts with this, so codes don't clash with other apps. */
const ID_PREFIX = 'growth-lobby-'

/** No 0, O, 1 or I: easy to read out loud and to type. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 5

/** How long a player waits for the GM's lobby to answer. */
const JOIN_TIMEOUT_MS = 20000

/** A player whose connection drops joins again by itself: after 1 second, 3, and so on, then every 15, this long. */
const REJOIN_AFTER_MS = [1000, 3000, 5000, 10000, 15000]
const REJOIN_FOR_MS = 15 * 60 * 1000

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
  /** `was`: when joining again, the connection they had. */
  | { type: 'hello'; protocol: number; player: string; was?: string }
  /** The character they bring, sent again on every change. Null: none (yet). */
  | { type: 'character'; character: Character | null }
  /** Something they did in the downtime going on, with the character they brought. */
  | { type: 'downtime'; act: DowntimeAct }
  /** Asking the GM for a new draw of traits, for a character they're making: the traits they drew. */
  | { type: 'reroll'; traits: EntryId<'traits'>[] }
  /**
   * Asking the GM to bring a character made with other rules, or in play in another campaign: an in-play copy. With what
   * its traits, weapons and so on are called: the GM may not have them.
   */
  | { type: 'enter'; character: Character; names: Names }
  /** How the character they brought is doing: health, this turn's dice, what they used. Sent on every change. */
  | { type: 'play'; play: PlayInfo | null }
  /** What came of an enemy's attack on them. Null: they took that back. */
  | { type: 'answer'; id: string; answer: AttackAnswer | null }
  /** Their character's attack or spell, aimed at an enemy in the fight; or taken back. */
  | { type: 'strike'; id: string; enemyId: string; name: string; strike: Strike }
  | { type: 'strike-off'; id: string }
  /** Their character treated someone else's wound: how much comes off it. Null: taken back. */
  | { type: 'treat'; id: string; characterId: string; amount: number | null }
  /** Their character hands something of theirs to someone else's. */
  | { type: 'hand'; characterId: string; thing: Thing }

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
  homebrew: UsedHomebrew | null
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
  | { type: 'trait'; change: TraitChange; characterId: string; trait: EntryId<'traits'> }
  /**
   * A character gets something, or it's taken from them. `who`: the character it came from or went to. Null: the GM.
   * Empty: they found it.
   */
  | { type: 'thing'; change: ThingChange; characterId: string; thing: Thing; count: number; who: string | null }
  /** The GM's answer to bringing a character made with other rules: allowed, the player gets an in-play copy. */
  | { type: 'enter'; characterId: string; allowed: boolean }
  /** The fight going on, as they see it; null when there's none. Everyone rolls their dice for each turn. */
  | { type: 'fight'; fight: FightInfo | null }
  /** How everyone in the lobby is doing: to treat each other's wounds. */
  | { type: 'party'; party: PartyFighter[] }
  /** What came of what they aimed at an enemy. Null: the GM took it back, and still has to say. */
  | { type: 'strike'; id: string; result: string | null }
  /** The GM changes a character's health or wounds. */
  | { type: 'health'; characterId: string; change: HealthChange }
  /** An enemy attacks their character; or the GM takes that back. */
  | { type: 'attack'; attack: Attack }
  | { type: 'attack-off'; id: string }

/** An enemy's attack on a player's character: they defend, or take the hit. */
export interface Attack {
  id: string
  /** The enemy's name. */
  from: string
  /** What it does, e.g. "Slash". */
  name: string
  roll: number
  damage: number | null
  effect: string
}

export type AttackAnswer = 'hit' | 'defended'

/** The fight, as players see it: which turn it is, who has the initiative, and the enemies, without their health. */
export interface FightInfo extends FightTurn {
  initiative: Pick<Initiative, 'side' | 'nth'>
  /** Neither side has anything left to do this turn. */
  over: boolean
  enemies: { id: string; name: string; state: ConditionState }[]
}

/** Another player's character, as everyone in the lobby sees it. */
export interface PartyFighter {
  characterId: string
  name: string
  state: ConditionState
  health: number
  maxHealth: number
  wound: number
  /** How many severe wounds it has. */
  severe: number
  /** How much more weight it can carry. */
  room: number
}

/** Giving a trait, taking one the GM gave back, or lifting a curse. */
export type TraitChange = 'give' | 'take' | 'lift'

/** Giving a character something to carry, or taking it. */
export type ThingChange = 'give' | 'take'

function campaignInfo(campaign: Campaign): SentInfo {
  return {
    id: campaign.id,
    name: campaign.name,
    description: campaign.description,
    ownCharacters: campaign.settings.ownCharacters,
    startingLevels: campaign.settings.startingLevels,
    traits: campaign.settings.traits,
    homebrew: forPlayers(campaignHomebrew(campaign), campaign.id),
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
  const homebrew = toUsedHomebrew(info.homebrew)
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
  const lobby = reactive<HostedLobby>({ campaignId, code, status: 'starting', error: '', players: [], attacks: {} })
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
        if (back) sendAgain(lobby, player)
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

// ---------- A fight, as the GM ----------

/** The fight, as players see it: not the enemies' health, and not the ones that aren't in it. */
function fightInfo(fight: Fight | null): FightInfo | null {
  if (!fight) return null
  const { id, turn, initiative } = fight
  return {
    id,
    turn,
    initiative: { side: initiative.side, nth: initiative.nth },
    over: turnOver.value,
    enemies: inFight(fight).map((enemy) => ({ id: enemy.id, name: enemy.name, state: stateOfEnemy(enemy) })),
  }
}

/** The fight in the campaign of the lobby hosted. */
const hostedFight = () => (hosted.value ? useCampaigns().find(hosted.value.campaignId)?.fight : undefined) ?? null

/** The players in this turn of the fight who can still do something: connected, with a character that isn't dead. */
const fighting = () =>
  (hosted.value?.players ?? []).flatMap((player) =>
    player.connected && player.characterId && !(player.play && stateOf(player.play.condition) === 'dead') ? [player.play] : [],
  )

/** How the players are doing this turn, for the initiative. */
function playerSide(fight: Fight): SideState {
  const plays = fighting()
  const rolled = (play: PlayInfo | null): play is PlayInfo =>
    play !== null && play.dice.length > 0 && sameTurn(play.fight, { id: fight.id, turn: fight.turn })
  if (plays.length === 0 || !plays.every(rolled)) return { dice: null, passed: false }
  const left = plays.filter((play) => play.diceLeft > 0)
  return {
    dice: left.reduce((sum, play) => sum + play.diceLeft, 0),
    passed: left.length > 0 && left.every((play) => play.passedAt === fight.initiative.nth),
  }
}

/** What happens to the initiative now. How much was done this turn: everything on the lists of both sides. */
function nextInitiative(fight: Fight) {
  const sides: Record<Side, SideState> = { players: playerSide(fight), enemies: enemySide(fight) }
  const done =
    fighting().reduce((sum, play) => sum + (play?.used.length ?? 0), 0) +
    inFight(fight).reduce((sum, enemy) => sum + enemy.log.length, 0)
  return settle(fight.initiative, sides, done)
}

/** Neither side has anything left to do this turn: the GM can start the next. */
export const turnOver = computed(() => {
  const fight = hostedFight()
  return fight !== null && nextInitiative(fight) === 'over'
})

// The initiative moves by itself when the side that has it passes or runs out of dice.
watch(
  () => {
    const fight = hostedFight()
    const next = fight && nextInitiative(fight)
    return next && typeof next === 'object' ? JSON.stringify(next) : ''
  },
  (next) => {
    if (next && hosted.value)
      useCampaigns().changeFight(hosted.value.campaignId, (fight) => setInitiative(fight, JSON.parse(next) as Initiative))
  },
)

// Players know which turn it is and who they're up against: everyone rolls their dice at the start of a turn.
watch(
  () => {
    const campaign = hosted.value ? useCampaigns().find(hosted.value.campaignId) : undefined
    return JSON.stringify(fightInfo(campaign?.fight ?? null))
  },
  (info) => {
    const fight = JSON.parse(info) as FightInfo | null
    for (const connection of playerConnections.values()) send(connection, { type: 'fight', fight })
  },
)

/** The characters the connected players brought, and how they're doing. */
function partyNow(lobby: HostedLobby, campaign: Campaign): PartyFighter[] {
  return lobby.players.flatMap(({ connected, characterId, play }) => {
    if (!connected || !characterId || play?.characterId !== characterId) return []
    const { condition, health } = play
    const character = campaign.characters.find((copy) => copy.character.id === characterId)?.character
    const sheet = character && computeSheet(character)
    return [
      {
        characterId,
        name: character?.name || 'Unnamed',
        state: stateOf(condition),
        health: condition.health,
        maxHealth: health,
        wound: condition.wound,
        severe: condition.severe.length,
        room: sheet ? Math.max(0, sheet.maxWeight - sheet.weight) : 0,
      },
    ]
  })
}

// Players see how the others are doing, as it changes: to treat each other's wounds.
watch(
  () => {
    const lobby = hosted.value
    const campaign = lobby ? useCampaigns().find(lobby.campaignId) : undefined
    return lobby && campaign ? JSON.stringify(partyNow(lobby, campaign)) : ''
  },
  (party) => {
    if (!party) return
    for (const connection of playerConnections.values()) send(connection, { type: 'party', party: JSON.parse(party) as PartyFighter[] })
  },
)

const characterName = (lobby: HostedLobby, characterId: string | null) =>
  useCampaigns()
    .find(lobby.campaignId)
    ?.characters.find((copy) => copy.character.id === characterId)?.character.name || 'Unnamed'

/** A player's attack or spell on an enemy. What the GM doesn't have to decide on happens right away. */
function takePlayerStrike(lobby: HostedLobby, player: LobbyPlayer, message: Extract<ToGm, { type: 'strike' }>) {
  const strike = readStrike(message.strike)
  const characterId = player.characterId
  if (!strike || !characterId) return
  const id = String(message.id)
  let result: string | null = 'not there any more'
  useCampaigns().changeFight(lobby.campaignId, (fight) => {
    const enemy = fight.enemies.find((other) => other.id === message.enemyId && !other.waiting)
    if (!enemy) return
    const name = `${characterName(lobby, characterId)}: ${String(message.name ?? '').slice(0, 80)}`
    result = receiveShot(fight, enemy, { id, characterId, name, strike })
  })
  if (result !== null) answerShot(characterId, id, result)
}

/** Tells a player what came of what they aimed at an enemy. Null: it's undecided again. */
export function answerShot(characterId: string, id: string, result: string | null) {
  const player = hosted.value?.players.find((p) => p.connected && p.characterId === characterId)
  const connection = player && playerConnections.get(player.id)
  if (connection) send(connection, { type: 'strike', id, result })
}

/** One player's character treated another's wound: that player's app takes it off, or puts it back. */
function passTreatment(lobby: HostedLobby, from: LobbyPlayer, message: Extract<ToGm, { type: 'treat' }>) {
  const treatment = String(message.id)
  const to = lobby.players.find((p) => p.connected && p.characterId === message.characterId)
  if (!to || to === from) return
  const { amount } = message
  changeHealthOf(
    to.id,
    amount === null
      ? { kind: 'unheal', treatment }
      : { kind: 'heal', amount: Number(amount) || 0, by: characterName(lobby, from.characterId), treatment },
  )
}

/** One player's character hands something to another's. It only leaves the first when it gets to the second. */
function passThing(lobby: HostedLobby, from: LobbyPlayer, message: Extract<ToGm, { type: 'hand' }>) {
  const thing = readThing(message.thing)
  const to = lobby.players.find((p) => p.connected && p.characterId === message.characterId)
  const giver = useCampaigns()
    .find(lobby.campaignId)
    ?.characters.find((copy) => copy.character.id === from.characterId)?.character
  if (!thing || !to || to === from || !giver || !hasThing(giver, thing)) return
  if (changeThing(to.id, 'give', thing, characterName(lobby, from.characterId)))
    changeThing(from.id, 'take', thing, characterName(lobby, to.characterId))
}

/** A player is back, e.g. after their phone was locked: attacks they hadn't answered yet are sent again. */
function sendAgain(lobby: HostedLobby, player: LobbyPlayer) {
  const connection = playerConnections.get(player.id)
  if (!connection) return
  for (const sent of Object.values(lobby.attacks)) {
    if (sent.answer !== null || sent.characterId !== player.characterId || sent.playerId === player.id) continue
    sent.playerId = player.id
    send(connection, { type: 'attack', attack: sent.attack })
  }
}

/** Changes the health or wounds of the character a player brought: their app does it. False: they're not connected. */
export function changeHealthOf(playerId: string, change: HealthChange): boolean {
  const player = hosted.value?.players.find((p) => p.id === playerId)
  const connection = playerConnections.get(playerId)
  if (!player?.characterId || !connection?.open) return false
  send(connection, { type: 'health', change, characterId: player.characterId })
  return true
}

/** An enemy attacks the character a player brought. `who`: that character's name. False: they're not connected. */
export function sendAttack(playerId: string, who: string, attack: Attack): boolean {
  const connection = playerConnections.get(playerId)
  if (!hosted.value || !connection?.open) return false
  const characterId = hosted.value.players.find((p) => p.id === playerId)?.characterId ?? null
  hosted.value.attacks[attack.id] = { attack, playerId, characterId, who, answer: null }
  send(connection, { type: 'attack', attack })
  return true
}

/** Aims what an enemy did at a player's character. */
export function aimAt(enemyName: string, entry: EnemyEntry, playerId: string, who: string): boolean {
  if (!entry.strike) return false
  const { roll, damage } = entry.strike
  const effect = entry.effect ?? ''
  return sendAttack(playerId, who, { id: entry.id, from: enemyName, name: entry.name, roll, damage, effect })
}

/** What a player did about an enemy's attack. Stopping it gives the players the initiative; taking that back undoes it. */
function takeAnswer(lobby: HostedLobby, attack: SentAttack, answer: AttackAnswer | null) {
  if (attack.answer === answer) return
  attack.answer = answer
  useCampaigns().changeFight(lobby.campaignId, (fight) => {
    undoInitiative(fight, attack.initiativeBefore)
    attack.initiativeBefore = answer === 'defended' ? winInitiative(fight, 'players') : undefined
  })
}

/** The enemies' attacks a player hasn't answered yet. */
export const openAttacks = (): SentAttack[] =>
  Object.values(hosted.value?.attacks ?? {}).filter((sent) => sent.answer === null)

/** A turn is over: attacks not answered yet are off, and what players aimed that the GM didn't answer is too. */
export function closeTurn(fight: Fight) {
  for (const [id, sent] of Object.entries(hosted.value?.attacks ?? {})) {
    const connection = playerConnections.get(sent.playerId)
    if (connection && sent.answer === null) send(connection, { type: 'attack-off', id })
  }
  if (hosted.value) hosted.value.attacks = {}
  for (const enemy of fight.enemies) {
    for (const shot of enemy.incoming) answerShot(shot.characterId, shot.id, 'the turn ended')
    enemy.incoming = []
  }
}

/** Takes an attack back, if the player hasn't answered it yet. */
export function withdrawAttack(id: string) {
  const attack = hosted.value?.attacks[id]
  if (!hosted.value || !attack) return
  const connection = playerConnections.get(attack.playerId)
  if (connection && !attack.answer) send(connection, { type: 'attack-off', id })
  delete hosted.value.attacks[id]
}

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

let joinPeer: Peer | null = null
let gmConnection: DataConnection | null = null

const { find: findCharacter, save: saveCharacter, characters } = useCharacters()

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
      gmConnection = null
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
    gmConnection = connection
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
      } else if (message?.type === 'enter') {
        takeEnterAnswer(lobby, String(message.characterId ?? ''), message.allowed === true)
      } else if (message?.type === 'fight') {
        takeFight(lobby, message.fight)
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

/** The campaign's info from the GM. A character the campaign doesn't allow any more isn't brought. */
function applyCampaignInfo(lobby: JoinedLobby, info: unknown) {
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

/** Joins again with the same code, name and character, e.g. after the connection dropped. */
export function rejoinLobby() {
  const lobby = joined.value
  if (!lobby) return
  keepTrying(lobby)
  joinLobby(lobby.code, lobby.player, lobby.characterId, lobby)
}

/** From now, it joins again by itself until it's in, or the time is up. */
function keepTrying(lobby: JoinedLobby) {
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
  gmConnection = null
  connection?.close()
  joined.value = null
  peer?.destroy()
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
function withCampaign(character: Character, campaign: CampaignInfo): Character {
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
  saveCharacter(withCampaign(offer.character, lobby.campaign))
  lobby.offers.splice(index, 1)
  if (offer.kind === 'ready' || !lobby.characterId) bringCharacter(offer.character.id)
}

export function declineOffer(index: number) {
  joined.value?.offers.splice(index, 1)
}

/** A trait the GM gave, took back or lifted (a curse): changed on the character, and they're told. */
function takeTraitChange(lobby: JoinedLobby, change: unknown, characterId: string, trait: EntryId<'traits'>) {
  const character = findCharacter(characterId)
  if (!character || !isId(trait) || (change !== 'give' && change !== 'take' && change !== 'lift')) return
  const has = character.traits.includes(trait)
  if (change === 'give' ? has : !has) return
  const given = character.givenTraits ?? []
  const name = character.name || 'your character'
  const known = mergedData(lobby.campaign.homebrew).traits.find((other) => other.id === trait)
  const what = known?.name ?? nameOf('traits', trait)
  if (change === 'give') {
    saveCharacter({ ...character, traits: [...character.traits, trait], givenTraits: [...given, trait] })
    lobby.news.push(known && isCurse(known) ? `Your GM put the curse ${what} on ${name}.` : `Your GM gave ${name} the trait ${what}.`)
  } else {
    const without = (ids: EntryId<'traits'>[]) => ids.filter((id) => id !== trait)
    saveCharacter({ ...character, traits: without(character.traits), givenTraits: without(given) })
    lobby.news.push(change === 'lift' ? `Your GM lifted the curse ${what} from ${name}.` : `Your GM took the trait ${what} from ${name}.`)
  }
}

/** The most of one thing the GM can give at once. */
export const MOST_AT_ONCE = 999

/** Something the character got, or that was taken from them: changed in their inventory, and they're told. */
function takeThingChange(lobby: JoinedLobby, message: Extract<ToPlayer, { type: 'thing' }>) {
  const saved = findCharacter(String(message.characterId ?? ''))
  const thing = readThing(message.thing)
  if (!saved || !thing || (message.change !== 'give' && message.change !== 'take')) return
  const character = copyCharacter(saved)
  const count = Math.min(MOST_AT_ONCE, Math.max(1, Math.round(Number(message.count)) || 1))
  if (message.change === 'give') addThing(character, thing, count)
  else if (!takeThing(character, thing, count)) return
  saveCharacter(character)
  const what = `${count > 1 ? `${count} × ` : ''}${describeThing(thing).name}`
  const name = character.name || 'your character'
  const who = message.who === null ? null : String(message.who ?? '').slice(0, 80)
  // What they found, they took themselves.
  if (who === '') return
  if (message.change === 'give') lobby.news.push(`${who ?? 'Your GM'} gave ${name}: ${what}.`)
  else lobby.news.push(who ? `${name} gave ${who}: ${what}.` : `Your GM took from ${name}: ${what}.`)
}

/** Hands something the character brought has to someone else in the lobby: the GM's app passes it on. */
export function handTo(characterId: string, thing: Thing) {
  if (gmConnection) send(gmConnection, { type: 'hand', characterId, thing })
}

// ---------- A fight, as a player ----------

/** The character brought, and its sheet and turn. */
function broughtPlay(lobby: JoinedLobby) {
  const character = lobby.characterId ? findCharacter(lobby.characterId) : undefined
  if (!character) return null
  const sheet = computeSheet(character)
  return { character, sheet, play: usePlay(character.id, sheet.health) }
}

/** The GM's fight a character is in, or null. */
export function fightOf(characterId: string): FightInfo | null {
  return joined.value?.characterId === characterId ? joined.value.fight : null
}

/** The others in the lobby with a character: the ones it can treat. Null: this character isn't in a lobby. */
export function othersOf(characterId: string): PartyFighter[] | null {
  const lobby = joined.value
  if (lobby?.status !== 'joined' || lobby.characterId !== characterId) return null
  return lobby.party.filter((other) => other.characterId !== characterId)
}

const turnOf = (fight: FightInfo | null): FightTurn | null => fight && { id: fight.id, turn: fight.turn }

/** The start of a character's turn: rolls their dice, for the GM's fight if they're in one. */
export function rollTurn(character: Character, sheet: CharacterSheet) {
  startTurn(character, sheet, turnOf(fightOf(character.id)))
}

const STATES: ConditionState[] = ['up', 'down', 'incapacitated', 'dead']

/** The fight changed: another turn, or it's over. Then nobody is out any more, and attacks not answered yet are off. */
function takeFight(lobby: JoinedLobby, value: unknown) {
  const turn = readFightTurn(value)
  const { enemies, initiative, over } = (value ?? {}) as Partial<FightInfo>
  // Another turn, or none: the attacks not answered are off.
  if (!turn || !sameTurn(turnOf(lobby.fight), turn)) lobby.attacks = []
  lobby.fight = turn && {
    ...turn,
    initiative: { side: initiative?.side === 'enemies' ? 'enemies' : 'players', nth: Number(initiative?.nth) || 0 },
    over: over === true,
    enemies: (Array.isArray(enemies) ? enemies : []).slice(0, 99).map((enemy) => ({
      id: String(enemy?.id ?? ''),
      name: String(enemy?.name ?? 'Enemy').slice(0, 80),
      state: STATES.find((state) => state === enemy?.state) ?? 'up',
    })),
  }
  joinTurn(lobby)
  // With the initiative there's no need to attack back.
  const play = broughtPlay(lobby)?.play
  if (play && lobby.fight?.initiative.side === 'players') play.turn.mayCounter = false
}

/**
 * Whether a character has to wait to act: the enemies have the initiative, and there's no attack to answer with one of
 * its own. Reactions don't have to.
 */
export function mustWait(play: Play): boolean {
  return fightOf(play.id)?.initiative.side === 'enemies' && !play.turn.mayCounter
}

/** Passes, or not after all: once everyone on their side with dice left passed, the enemies have the initiative. */
export function passTurn(play: Play, passed: boolean) {
  play.turn.passedAt = passed ? (fightOf(play.id)?.initiative.nth ?? null) : null
}

/**
 * The character brought is in the fight's turn: the one before ended, so what was left open happens now. Out of the
 * fight (it's over), there are no more turns. Someone incapacitated has nothing to choose: their dice roll by themselves.
 */
function joinTurn(lobby: JoinedLobby) {
  const brought = broughtPlay(lobby)
  if (!brought) return
  const { character, sheet, play } = brought
  const turn = turnOf(lobby.fight)
  const was = play.turn.fight
  // Another fight, or none: the one they were in is over. Turns by themselves, outside a fight, don't go on in one.
  if (was?.id !== turn?.id) {
    endTurns(play)
    if (was) combatOver(play, sheet)
  }
  if (turn && !sameTurn(play.turn.fight, turn)) {
    beginTurn(play, sheet, turn)
    if (stateOf(play.condition) === 'incapacitated') startTurn(character, sheet, turn)
  }
}

function readParty(value: unknown): PartyFighter[] {
  if (!Array.isArray(value)) return []
  const number = (n: unknown) => Math.min(999, Math.max(0, Math.round(Number(n)) || 0))
  return value
    .filter((other) => typeof other === 'object' && other !== null)
    .slice(0, 30)
    .map((other: Partial<PartyFighter>) => ({
      characterId: String(other.characterId ?? ''),
      name: String(other.name ?? 'Unnamed').slice(0, 80),
      state: STATES.find((state) => state === other.state) ?? 'up',
      health: number(other.health),
      maxHealth: number(other.maxHealth),
      wound: number(other.wound),
      severe: number(other.severe),
      room: number(other.room),
    }))
}

/** Aims an attack or a spell used this turn at an enemy: the GM's app says what comes of it. */
export function aim(play: Play, entry: TurnEntry, enemyId: string) {
  const enemy = fightOf(play.id)?.enemies.find((other) => other.id === enemyId)
  const used = play.turn.log.find((other) => other.id === entry.id)
  if (!enemy || !used?.strike || !gmConnection?.open) return
  const id = newMark()
  used.aiming = used.several === true
  used.aimed = [...(used.aimed ?? []), { id, name: enemy.name, result: null }]
  send(gmConnection, { type: 'strike', id, enemyId, name: used.name, strike: used.strike })
}

/** What came of something aimed at an enemy. */
function takeResult(lobby: JoinedLobby, id: string, result: string | null) {
  const log = broughtPlay(lobby)?.play.turn.log ?? []
  const aimed = log.flatMap((entry) => entry.aimed ?? []).find((other) => other.id === id)
  if (aimed) aimed.result = result
}

/** Treats another character in the lobby: `amount` comes off their wound. Returns the treatment's id, for Undo. */
export function treat(characterId: string, amount: number): string | undefined {
  if (!gmConnection?.open) return undefined
  const id = newMark()
  send(gmConnection, { type: 'treat', id, characterId, amount })
  return id
}

/** Undo: also what the last thing did to someone else in the lobby. */
export function takeBack(play: Play) {
  const last = undoLast(play)
  if (!last || !gmConnection?.open) return
  for (const { id } of last.aimed ?? []) send(gmConnection, { type: 'strike-off', id })
  if (last.treatment) send(gmConnection, { type: 'treat', id: last.treatment, characterId: last.patient ?? '', amount: null })
  if (last.attack && joined.value?.fight && joined.value.characterId === play.id) {
    // Back on top, to answer again.
    joined.value.attacks.unshift(last.attack as Attack)
    play.turn.theirRoll = (last.attack as Attack).roll || null
    send(gmConnection, { type: 'answer', id: last.attack.id, answer: null })
  }
}

/** The GM changed their health or wounds. Undoing takes back what the last thing did to others too. */
function takeHealthChange(lobby: JoinedLobby, characterId: string, change: HealthChange) {
  const brought = broughtPlay(lobby)
  if (brought?.character.id !== characterId) return
  if (change?.kind !== 'undo') applyHealthChange(brought.character, brought.sheet, change)
  else if (brought.play.turn.log.at(-1)?.id === change.entry) takeBack(brought.play)
}

/** An enemy's attack: its roll is "their roll" from now, to defend against it. */
function receiveAttack(lobby: JoinedLobby, value: unknown) {
  const attack = value as Partial<Attack> | null
  const brought = broughtPlay(lobby)
  if (typeof attack !== 'object' || attack === null || typeof attack.id !== 'string' || !brought) return
  // Answered while the connection was gone: the GM's app didn't hear it.
  const answered = brought.play.turn.log.find((entry) => entry.attack?.id === attack.id)
  if (answered) {
    const hit = answered.key === 'event/hit' || answered.note === 'lands'
    if (gmConnection) send(gmConnection, { type: 'answer', id: attack.id, answer: hit ? 'hit' : 'defended' })
    return
  }
  const number = (n: unknown) => Math.min(999, Math.max(0, Math.round(Number(n)) || 0))
  lobby.attacks = lobby.attacks.filter((other) => other.id !== attack.id)
  lobby.attacks.push({
    id: attack.id,
    from: String(attack.from ?? 'An enemy').slice(0, 80),
    name: String(attack.name ?? 'Attack').slice(0, 80),
    roll: number(attack.roll),
    damage: typeof attack.damage === 'number' ? number(attack.damage) : null,
    effect: String(attack.effect ?? '').slice(0, 400),
  })
  if (lobby.attacks.length === 1) brought.play.turn.theirRoll = lobby.attacks[0].roll || null
}

/** Answered, or taken back: the next one's roll is "their roll" now. */
function dropAttack(lobby: JoinedLobby, id: string) {
  const first = lobby.attacks[0]?.id === id
  lobby.attacks = lobby.attacks.filter((attack) => attack.id !== id)
  const brought = broughtPlay(lobby)
  if (first && brought) brought.play.turn.theirRoll = lobby.attacks[0]?.roll || null
}

/** The enemies' attacks on a character, not answered yet. */
export const attacksOn = (characterId: string): Attack[] =>
  joined.value?.characterId === characterId ? joined.value.attacks : []

/** An enemy's attack is stopped some other way, or they take the hit. In their list, so Undo brings it back. */
export function answerAttack(id: string, answer: AttackAnswer) {
  const lobby = joined.value
  const attack = lobby?.attacks.find((other) => other.id === id)
  if (!lobby || !attack) return
  const brought = broughtPlay(lobby)
  if (brought) {
    const name = `${attack.from}: ${attack.name}`
    const { turn } = brought.play
    if (answer === 'hit' && attack.damage) takeAttack(brought.play, attack.damage, attack.roll, name)
    else record(turn, 'event/attack', name, undefined, { note: answer === 'hit' ? 'lands' : 'stopped' })
    const entry = turn.log.at(-1)
    if (entry) {
      entry.attack = { ...attack }
      entry.counterBefore = turn.mayCounter
    }
    // Not stopped, and still standing: they can attack back.
    const standing = stateOf(brought.play.condition) === 'up' && unspentOf(turn.rolled).length > 0
    turn.mayCounter = answer === 'hit' && standing && lobby.fight?.initiative.side === 'enemies'
  }
  giveAnswer(lobby, id, answer)
}

/** A reaction stops an enemy's attack: `entry` is the reaction, still to go in the list. */
export function stopAttack(characterId: string, attack: Attack, entry: Omit<TurnEntry, 'id'>) {
  const lobby = joined.value
  if (lobby?.characterId !== characterId) return
  entry.attack = { ...attack }
  giveAnswer(lobby, attack.id, 'defended')
}

function giveAnswer(lobby: JoinedLobby, id: string, answer: AttackAnswer) {
  dropAttack(lobby, id)
  if (gmConnection) send(gmConnection, { type: 'answer', id, answer })
}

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

export function dismissNews(index: number) {
  joined.value?.news.splice(index, 1)
}

/** Asks the GM for a new draw of traits, showing them the traits drawn. False: not connected. */
export function askReroll(traits: EntryId<'traits'>[]): boolean {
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
    if (joined.value) keepTrying(joined.value)
  }
  return session
}
