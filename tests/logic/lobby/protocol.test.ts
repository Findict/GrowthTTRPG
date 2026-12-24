import { expect, it } from 'vitest'
import { aCharacter } from '../../make'
import { isCharacter, isLobbyCode, newLobbyCode, normalizeCode, readCampaignInfo } from '@/logic/lobby/protocol'

it('a new lobby code is one that can be typed in', () => {
  for (let i = 0; i < 200; i++) expect(isLobbyCode(newLobbyCode())).toBe(true)
  expect(normalizeCode(' hg-2y9 ')).toBe('HG2Y9')
  for (const code of ['HG2Y', 'HG2Y90', 'HG2YO', 'HG2Y0', 'HG2YI', 'HG2Y1']) expect(isLobbyCode(code)).toBe(false)
})

it("what another browser sends is checked: it doesn't have to be a character or a campaign", () => {
  expect(isCharacter(aCharacter())).toBe(true)
  for (const value of [null, 'Ada', {}, { ...aCharacter(), dice: '2d4' }]) expect(isCharacter(value)).toBe(false)
  for (const value of [null, {}, { lore: 'x', traits: 7, homebrew: [], startingLevels: 'many' }])
    expect(readCampaignInfo(value)).toMatchObject({ startingLevels: 2, homebrew: null, lore: [] })
})
