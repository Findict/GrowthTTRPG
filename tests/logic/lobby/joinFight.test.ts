import { beforeEach, describe, expect, it } from 'vitest'
import { computeSheet } from '@/logic/character/character'
import { countOf } from '@/logic/character/inventory'
import { usePlay } from '@/logic/character/play'
import { useCharacters } from '@/logic/character/storage'
import { allyHurt, answerAttack, attacksOn, readParty, receiveAttack, rollTurn, takeDay, takeFight } from '@/logic/lobby/joinFight'
import { joined, type JoinedLobby } from '@/logic/lobby/joinState'
import { takeExperience, takeThingChange } from '@/logic/lobby/receiving'
import type { Character } from '@/types'
import { aCharacter, armor, item, weapon } from '../../make'

// A player's side of a lobby: what arrives from the GM, without a connection.

const { find, save } = useCharacters()

let character: Character
let lobby: JoinedLobby

beforeEach(() => {
  character = aCharacter({ armor: armor('Chain armor'), weapon: weapon('Mace'), startGear: { weapon: weapon('Mace'), shield: null, armor: null } })
  save(character)
  joined.value = { status: 'joined', characterId: character.id, fight: null, attacks: [], party: [], news: [] } as unknown as JoinedLobby
  lobby = joined.value!
})

const play = () => usePlay(character.id, computeSheet(character).health)
const fight = (more = {}) => ({ id: 'f', turn: 1, initiative: { side: 'enemies', nth: 1 }, over: false, enemies: [], ...more })
const attack = (more = {}) => ({ id: 'a', from: 'Goblin', name: 'Heavy attack', roll: 3, damage: 4, effect: 'Hit', ...more })

describe("an enemy's attack", () => {
  it('goes through armor, less what it ignores', () => {
    takeFight(lobby, fight())
    const { health } = play().condition
    receiveAttack(lobby, attack({ ignores: 1 }))
    expect(play().marks.attacked).toBe(true)
    answerAttack('a', 'hit')
    expect(attacksOn(character.id)).toEqual([])
    expect(play().condition.health).toBe(health - 3)
  })
})

describe('a fight', () => {
  it('starts with nothing left from the one before', () => {
    takeFight(lobby, fight())
    Object.assign(play().marks, { armorLess: 2, hurt: true })
    takeFight(lobby, fight({ turn: 2 }))
    expect(play().marks.armorLess).toBe(2)
    takeFight(lobby, fight({ id: 'another' }))
    expect(play().marks).toMatchObject({ armorLess: 0, hurt: false })
  })

  it('says whether an ally was hit', () => {
    expect(allyHurt(play())).toBe(false)
    lobby.party = readParty([{ characterId: 'ally', hurt: true }])
    expect(allyHurt(play())).toBe(true)
  })
})

describe('from the GM', () => {
  it('the end of a day: they rest once, and rolling dice is for that until a fight starts', () => {
    play().condition.health = 1
    takeDay(lobby, 'someone else', 'monday')
    expect(play().turn.resting).toBe(false)
    takeDay(lobby, character.id, 'monday')
    takeDay(lobby, character.id, 'monday')
    expect(lobby.news).toEqual(['The day is over. Ada can rest: see the Play tab.'])
    const sheet = computeSheet(character)
    rollTurn(character, sheet)
    const dice = JSON.stringify(play().turn.rolled)
    rollTurn(character, sheet)
    expect(JSON.stringify(play().turn.rolled)).toBe(dice)
    takeFight(lobby, fight())
    expect(play().turn).toMatchObject({ resting: false, rolled: [] })
  })

  it('experience for a fight is added, and they are told', () => {
    const [name] = Object.entries(computeSheet(find(character.id)!).proficiencies).find(([, value]) => value > 0)!
    takeExperience(lobby, character.id, { [name]: 3, Nonsense: 50, Swords: -4 })
    expect(find(character.id)!.experience).toEqual({ [name]: 3 })
    expect(lobby.news).toEqual([`Experience from the fight for Ada: +3 ${name}.`])
    takeExperience(lobby, character.id, 'nonsense')
    expect(lobby.news).toHaveLength(1)
  })

  it('several of one thing leave at once, or none when there are too few', () => {
    const arrows = { kind: 'items', id: item('Arrow') } as const
    save({ ...find(character.id)!, inventory: [{ ...arrows, count: 12 }] })
    const take = (count: number) => takeThingChange(lobby, { type: 'thing', change: 'take', characterId: character.id, thing: arrows, count, who: 'Bo' })
    take(10)
    take(10)
    expect(countOf(find(character.id)!, arrows)).toBe(2)
    expect(lobby.news).toEqual(['Ada gave Bo: 10 × Arrow.'])
  })
})
