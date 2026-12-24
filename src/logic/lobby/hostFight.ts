import { computed, watch } from 'vue'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import { computeSheet } from '@/logic/character/character'
import { hasThing, readThing } from '@/logic/character/inventory'
import { readStrike, sameTurn, type HealthChange, type PlayInfo } from '@/logic/character/play'
import { stateOf } from '@/logic/character/wounds'
import {
  enemySide,
  inFight,
  receiveShot,
  setInitiative,
  stateOfEnemy,
  undoInitiative,
  winInitiative,
  type EnemyEntry,
  type Fight,
} from '@/logic/encounters/fight'
import { settle, type Initiative, type Side, type SideState } from '@/logic/encounters/initiative'
import { changeThing } from './hostGiving'
import { hosted, playerConnections, type HostedLobby, type LobbyPlayer, type SentAttack } from './hostState'
import { MOST_AT_ONCE, send, type Attack, type AttackAnswer, type FightInfo, type PartyFighter, type ToGm } from './protocol'

// The fight in a lobby, as the GM: who has the initiative, players' attacks on enemies, and enemies' attacks on players.

/** The fight, as players see it: not the enemies' health, and not the ones that aren't in it. */
export function fightInfo(fight: Fight | null): FightInfo | null {
  if (!fight) return null
  const { id, turn, initiative } = fight
  return {
    id,
    turn,
    initiative: { side: initiative.side, nth: initiative.nth, surprise: initiative.surprise },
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
export function partyNow(lobby: HostedLobby, campaign: Campaign): PartyFighter[] {
  return lobby.players.flatMap(({ connected, characterId, play }) => {
    if (!connected || !characterId || play?.characterId !== characterId) return []
    const { condition, health, hurt } = play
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
        hurt,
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
export function takePlayerStrike(lobby: HostedLobby, player: LobbyPlayer, message: Extract<ToGm, { type: 'strike' }>) {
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
export function passTreatment(lobby: HostedLobby, from: LobbyPlayer, message: Extract<ToGm, { type: 'treat' }>) {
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
export function passThing(lobby: HostedLobby, from: LobbyPlayer, message: Extract<ToGm, { type: 'hand' }>) {
  const thing = readThing(message.thing)
  const to = lobby.players.find((p) => p.connected && p.characterId === message.characterId)
  const giver = useCampaigns()
    .find(lobby.campaignId)
    ?.characters.find((copy) => copy.character.id === from.characterId)?.character
  const count = Math.min(MOST_AT_ONCE, Math.max(1, Math.round(Number(message.count)) || 1))
  if (!thing || !to || to === from || !giver || !hasThing(giver, thing, count)) return
  if (changeThing(to.id, 'give', thing, characterName(lobby, from.characterId), count))
    changeThing(from.id, 'take', thing, characterName(lobby, to.characterId), count)
}

/** A player is back, e.g. after their phone was locked: attacks they hadn't answered yet are sent again. */
export function sendAgain(lobby: HostedLobby, player: LobbyPlayer) {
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
  const { roll, damage, ignores, lowers } = entry.strike
  const effect = entry.effect ?? ''
  return sendAttack(playerId, who, { id: entry.id, from: enemyName, name: entry.name, roll, damage, effect, ignores, lowers })
}

/** What a player did about an enemy's attack. Stopping it gives the players the initiative; taking that back undoes it. */
export function takeAnswer(lobby: HostedLobby, attack: SentAttack, answer: AttackAnswer | null) {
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
