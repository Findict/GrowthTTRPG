import { ref, watch } from 'vue'
import { newId } from '@/data/ids'
import { useCampaigns } from '@/logic/campaign/campaigns'
import type { PlayInfo } from '@/logic/character/play'
import { inFight, type Fight, type FightEnemy } from '@/logic/encounters/fight'
import type { Side } from '@/logic/encounters/initiative'
import type { RolledDie } from '@/types'
import { hosted, type HostedLobby, type LobbyPlayer, type SentAttack } from './hostState'
import { gmConnection, joined } from './joinState'
import { send } from './protocol'

// The GM's log of every roll in the lobby: energy dice, what they were used for and what came of it, checks and saving
// throws, by players and enemies. It follows each one's list for their turn, so what comes of something later is filled
// in, and what they take back is crossed out. Kept for the tab only, like the lobby: a reload doesn't lose it.

export interface RollLine {
  id: string
  /** The turn's dice and list it belongs to. Empty: it stands on its own, e.g. a check. */
  turnId: string
  /** When, as an ISO date. */
  at: string
  /** The turn of the fight. Null: outside one. */
  turn: number | null
  side: Side
  who: string
  name: string
  note: string
  /** A check. Null: it isn't one. */
  passed: boolean | null
  /** They took it back. */
  undone: boolean
}

/** Someone's turn: their dice and what they did with them. */
export interface TurnRolls {
  /** Whose: the character's or the enemy's id. */
  source: string
  side: Side
  who: string
  turn: number | null
  turnId: string
  dice: readonly RolledDie[]
  used: readonly { id: string | number; name: string; note: string; passed: boolean | null }[]
}

const MOST = 300
const KEY = 'growth.lobby-rolls'

/** The log of the lobby this browser hosts, the oldest first. */
export const rolls = ref<RollLine[]>([])
let campaign = ''

function trim(lines: RollLine[]) {
  if (lines.length > MOST) lines.splice(0, lines.length - MOST)
}

/** Opens the log of a campaign's lobby: what this tab has of it, or a new one. */
export function openRolls(campaignId: string) {
  if (campaign === campaignId) return
  campaign = campaignId
  rolls.value = []
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { campaign?: string; lines?: RollLine[] } | null
    if (saved?.campaign === campaignId && Array.isArray(saved.lines)) rolls.value = saved.lines
  } catch {
    // Not readable: a new one.
  }
}

watch(
  rolls,
  (lines) => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ campaign, lines }))
    } catch {
      // No room: then it's only gone after a reload.
    }
  },
  { deep: true },
)

/** "5 (d6), 2 (d6)" */
const diceText = (dice: readonly RolledDie[]) =>
  dice.map((die) => `${die.value} (${die.locked ? 'held' : `d${die.size}`})`).join(', ')

/** Brings the log up to date with someone's turn. */
export function follow(lines: RollLine[], { source, side, who, turn, turnId, dice, used }: TurnRolls) {
  if (!turnId) return
  const mine = `${source}/${turnId}`
  const add = (id: string, name: string, note: string, passed: boolean | null = null) =>
    lines.push({ id, turnId: mine, at: new Date().toISOString(), turn, side, who, name, note, passed, undone: false })
  const diceId = `${mine}/dice`
  if (dice.length && !lines.some((line) => line.id === diceId)) add(diceId, 'Energy dice', diceText(dice))
  const there = new Set([diceId])
  for (const { id, name, note, passed } of used) {
    const lineId = `${mine}/${id}`
    there.add(lineId)
    const line = lines.find((other) => other.id === lineId)
    if (line && !line.undone) Object.assign(line, { name, note, passed })
    else {
      // The number of something they took back can be used again.
      if (line) line.id = `${lineId}/${newId()}`
      add(lineId, name, note, passed)
    }
  }
  // Still the same turn, and not on their list any more: taken back.
  for (const line of lines) if (line.turnId === mine && !there.has(line.id)) line.undone = true
  trim(lines)
}

/** A roll on its own, e.g. a check. */
export function addRoll(who: string, side: Side, name: string, note: string, passed: boolean | null = null) {
  const turn = (hosted.value && useCampaigns().find(hosted.value.campaignId)?.fight?.turn) || null
  rolls.value.push({ id: newId(), turnId: '', at: new Date().toISOString(), turn, side, who, name, note, passed, undone: false })
  trim(rolls.value)
}

export function characterName(lobby: HostedLobby, characterId: string | null): string | undefined {
  return useCampaigns().find(lobby.campaignId)?.characters.find((copy) => copy.character.id === characterId)?.character.name
}

export const playerRolls = (play: PlayInfo, who: string): TurnRolls => ({
  source: play.characterId,
  side: 'players',
  who,
  turn: play.fight?.turn ?? null,
  turnId: play.turnId,
  dice: play.dice,
  used: play.used.map(({ id, name, note, detail, passed }) => ({ id, name, note: detail || note, passed })),
})

/** A player's app told how their turn is going. */
export function followPlayer(lobby: HostedLobby, { name, play }: LobbyPlayer) {
  if (play) follow(rolls.value, playerRolls(play, characterName(lobby, play.characterId) || name))
}

const ANSWERS = { hit: 'it lands', defended: 'defended' }

export const enemyRolls = (fight: Fight, enemy: FightEnemy, attacks: Record<string, SentAttack> = {}): TurnRolls => ({
  source: enemy.id,
  side: 'enemies',
  who: enemy.name,
  turn: fight.turn,
  turnId: enemy.turnId,
  dice: enemy.dice,
  used: enemy.log.map(({ id, name, note }) => {
    const sent = attacks[id]
    const aimed = sent ? `→ ${sent.who}: ${sent.answer ? ANSWERS[sent.answer] : '…'}` : ''
    return { id, name, note: [note, aimed].filter(Boolean).join(' '), passed: null }
  }),
})

watch(
  () => {
    const lobby = hosted.value
    const fight = lobby && useCampaigns().find(lobby.campaignId)?.fight
    return fight ? JSON.stringify(inFight(fight).map((enemy) => enemyRolls(fight, enemy, lobby.attacks))) : ''
  },
  (all) => {
    if (all) for (const turn of JSON.parse(all) as TurnRolls[]) follow(rolls.value, turn)
  },
)

/** A check or saving throw rolled by hand for a character: the GM's log gets it, from a player's app or the GM's own. */
export function tellCheck(characterId: string, text: string, passed: boolean) {
  if (joined.value?.characterId === characterId && gmConnection?.open) send(gmConnection, { type: 'check', text, passed })
  else if (hosted.value) {
    const who = characterName(hosted.value, characterId)
    if (who !== undefined) addRoll(who || 'Unnamed', 'players', 'Check', text, passed)
  }
}
