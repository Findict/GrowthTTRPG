import type { DataConnection, PeerError } from 'peerjs'
import {
  campaignHomebrew,
  checkedSettings,
  LORE_KINDS,
  sharedLore,
  type Campaign,
  type SharedLore,
} from '@/logic/campaign/campaigns'
import type { AgainstArmor } from '@/logic/character/armor'
import type { FightTurn, HealthChange, PlayInfo, Strike } from '@/logic/character/play'
import type { ConditionState } from '@/logic/character/wounds'
import type { DowntimeAct, DowntimeInfo } from '@/logic/downtime/downtime'
import type { Initiative } from '@/logic/encounters/initiative'
import { forPlayers, toUsedHomebrew, type UsedHomebrew } from '@/logic/homebrew/homebrew'
import { rulesetFor, type Names, type Ruleset } from '@/logic/rulesets/rulesets'
import type { TraitRules } from '@/logic/rulesets/traitRules'
import type { Character, EntryId, Thing } from '@/types'

// What goes over the wire in a lobby, browser to browser (WebRTC, through PeerJS): the messages between a player and the GM,
// and lobby codes. The GM's side is in host and the files named after it, a player's in join, bringing, receiving and theirs.

// The GM's browser hosts the lobby under a short code, and players' browsers connect to it directly. The free public
// PeerJS server (0.peerjs.com) only introduces the browsers to each other; after that, everything goes straight
// between them. To use another PeerJS server, change PEER_OPTIONS.

/** Raise when the messages change: a player and a GM on different versions can't play together. */
export const PROTOCOL = 14

/** The public PeerJS server by default. Another one: { host: 'peer.example.com', port: 443, secure: true }. */
export const PEER_OPTIONS = { debug: 1 }

/** Every lobby's id on the PeerJS server starts with this, so codes don't clash with other apps. */
export const ID_PREFIX = 'growth-lobby-'

/** No 0, O, 1 or I: easy to read out loud and to type. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 5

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
export type ToGm =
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
  /** A check they rolled outside their turn's list: the GM sees every roll. */
  | { type: 'check'; text: string; passed: boolean }
  /** Their character hands something of theirs to someone else's, or this many of it. */
  | { type: 'hand'; characterId: string; thing: Thing; count: number }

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
export type ToPlayer =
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
  /** A character gets experience for a fight, by proficiency. */
  | { type: 'experience'; characterId: string; experience: Record<string, number> }
  /** The GM's answer to bringing a character made with other rules: allowed, the player gets an in-play copy. */
  | { type: 'enter'; characterId: string; allowed: boolean }
  /** The fight going on, as they see it; null when there's none. Everyone rolls their dice for each turn. */
  | { type: 'fight'; fight: FightInfo | null }
  /** A day ended for a character: they rest. Sent again when they come back, by the same id. */
  | { type: 'day'; characterId: string; day: string }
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
export interface Attack extends AgainstArmor {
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
  /** It took damage in this fight. */
  hurt: boolean
}

/** Giving a trait, taking one the GM gave back, or lifting a curse. */
export type TraitChange = 'give' | 'take' | 'lift'

/** Giving a character something to carry, or taking it. */
export type ThingChange = 'give' | 'take'

/** The most of one thing that can be given at once. */
export const MOST_AT_ONCE = 999

export function campaignInfo(campaign: Campaign): SentInfo {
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
export function readCampaignInfo(value: unknown): CampaignInfo {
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
export function isCharacter(value: unknown): value is Character {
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
export function send(connection: DataConnection, message: ToGm | ToPlayer) {
  if (connection.open) void connection.send(JSON.parse(JSON.stringify(message)))
}

/** What went wrong, for people. */
export function describeError(error: PeerError<string>, code: string): string {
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
