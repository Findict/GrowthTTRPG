import { computeSheet } from '@/logic/character/character'
import { unspentOf } from '@/logic/character/paying'
import {
  applyHealthChange,
  beginTurn,
  clearFight,
  combatOver,
  endTurns,
  markAttacked,
  newMark,
  readFightTurn,
  record,
  sameTurn,
  startTurn,
  takeAttack,
  undoLast,
  usePlay,
  type FightTurn,
  type HealthChange,
  type Play,
  type TurnEntry,
} from '@/logic/character/play'
import { endDay, rollRest } from '@/logic/character/rest'
import { stateOf, type ConditionState } from '@/logic/character/wounds'
import { useCharacters } from '@/logic/character/storage'
import type { Character, CharacterSheet } from '@/types'
import { gmConnection, joined, type JoinedLobby } from './joinState'
import { send, type Attack, type AttackAnswer, type FightInfo, type PartyFighter } from './protocol'

// The fight in a lobby, as a player: their turn in it, what they aim at enemies, and enemies' attacks on them.

const { find: findCharacter } = useCharacters()

/** The character brought, and its sheet and turn. */
export function broughtPlay(lobby: JoinedLobby) {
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

/** The start of a character's turn: rolls their dice, for the GM's fight if they're in one. Or for their rest. */
export function rollTurn(character: Character, sheet: CharacterSheet) {
  const fight = turnOf(fightOf(character.id))
  const play = usePlay(character.id, sheet.health)
  if (play.turn.resting && !fight) rollRest(character, play)
  else startTurn(character, sheet, fight)
}

/** The GM ended the day: the character brought rests, once. */
export function takeDay(lobby: JoinedLobby, characterId: string, day: string) {
  const brought = broughtPlay(lobby)
  if (!day || brought?.character.id !== characterId || !endDay(brought.character, brought.sheet, day)) return
  lobby.news.push(`The day is over. ${brought.character.name || 'Your character'} can rest: see the Play tab.`)
}

const STATES: ConditionState[] = ['up', 'down', 'incapacitated', 'dead']

/** The fight changed: another turn, or it's over. Then nobody is out any more, and attacks not answered yet are off. */
export function takeFight(lobby: JoinedLobby, value: unknown) {
  const turn = readFightTurn(value)
  const { enemies, initiative, over } = (value ?? {}) as Partial<FightInfo>
  // Another turn, or none: the attacks not answered are off.
  if (!turn || !sameTurn(turnOf(lobby.fight), turn)) lobby.attacks = []
  lobby.fight = turn && {
    ...turn,
    initiative: {
      side: initiative?.side === 'enemies' ? 'enemies' : 'players',
      nth: Number(initiative?.nth) || 0,
    },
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

/** Whether someone else on a character's side took damage in this fight. Outside a lobby, the player says so. */
export const allyHurt = ({ id, marks }: Play) => marks.allyHurt || (othersOf(id) ?? []).some((other) => other.hurt)

/** Passes, or not after all: once everyone on their side with dice left passed, the enemies have the initiative. */
export function passTurn(play: Play, passed: boolean) {
  play.turn.passedAt = passed ? (fightOf(play.id)?.initiative.nth ?? null) : null
}

/**
 * The character brought is in the fight's turn: the one before ended, so what was left open happens now. Out of the
 * fight (it's over), there are no more turns. Someone incapacitated has nothing to choose: their dice roll by themselves.
 */
export function joinTurn(lobby: JoinedLobby) {
  const brought = broughtPlay(lobby)
  if (!brought) return
  const { character, sheet, play } = brought
  const turn = turnOf(lobby.fight)
  const was = play.turn.fight
  // Another fight, or none: the one they were in is over. Turns by themselves, outside a fight, don't go on in one.
  if (was?.id !== turn?.id) {
    endTurns(play)
    clearFight(play)
    if (was) combatOver(play, sheet)
  }
  if (turn && !sameTurn(play.turn.fight, turn)) {
    beginTurn(play, sheet, turn)
    if (stateOf(play.condition) === 'incapacitated') startTurn(character, sheet, turn)
  }
}

export function readParty(value: unknown): PartyFighter[] {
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
      hurt: other.hurt === true,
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
export function takeResult(lobby: JoinedLobby, id: string, result: string | null) {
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
export function takeHealthChange(lobby: JoinedLobby, characterId: string, change: HealthChange) {
  const brought = broughtPlay(lobby)
  if (brought?.character.id !== characterId) return
  if (change?.kind !== 'undo') applyHealthChange(brought.character, brought.sheet, change)
  else if (brought.play.turn.log.at(-1)?.id === change.entry) takeBack(brought.play)
}

/** An enemy's attack: its roll is "their roll" from now, to defend against it. */
export function receiveAttack(lobby: JoinedLobby, value: unknown) {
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
    ignores: number(attack.ignores),
    lowers: number(attack.lowers),
  })
  markAttacked(brought.play)
  if (lobby.attacks.length === 1) brought.play.turn.theirRoll = lobby.attacks[0].roll || null
}

/** Answered, or taken back: the next one's roll is "their roll" now. */
export function dropAttack(lobby: JoinedLobby, id: string) {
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
    const { ignores, lowers } = attack
    const armor = brought.sheet.armor?.points ?? 0
    if (answer === 'hit' && attack.damage) takeAttack(brought.play, attack.damage, attack.roll, name, { armor, ignores, lowers })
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
