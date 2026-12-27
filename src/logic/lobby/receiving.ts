import { addExperience, copyCharacter, levelText } from '@/logic/character/character'
import { addThing, describeThing, readThing, takeThing } from '@/logic/character/inventory'
import { mergedData, nameOf } from '@/logic/homebrew/homebrew'
import { useCharacters } from '@/logic/character/storage'
import { isId } from '@/data/ids'
import { PROFICIENCY_NAMES } from '@/data/load'
import { isCurse } from '@/data/traits'
import type { EntryId, Thing } from '@/types'
import { bringCharacter, withCampaign } from './bringing'
import { gmConnection, joined, type JoinedLobby } from './joinState'
import { MOST_AT_ONCE, send, type ToPlayer } from './protocol'

// What a player gets from the GM: characters, traits, things, and a new draw of traits. Handing things to others too.

const { find: findCharacter, save: saveCharacter } = useCharacters()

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
export function takeTraitChange(lobby: JoinedLobby, change: unknown, characterId: string, trait: EntryId<'traits'>) {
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

/** Something the character got, or that was taken from them: changed in their inventory, and they're told. */
export function takeThingChange(lobby: JoinedLobby, message: Extract<ToPlayer, { type: 'thing' }>) {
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

/** Experience the GM gives the character for a fight, by proficiency: added to it, and they're told. */
export function takeExperience(lobby: JoinedLobby, characterId: string, value: unknown) {
  const saved = findCharacter(characterId)
  if (!saved || typeof value !== 'object' || value === null) return
  const character = copyCharacter(saved)
  const got: string[] = []
  let levels = ''
  for (const [proficiency, given] of Object.entries(value)) {
    const amount = Math.min(MOST_AT_ONCE, Math.round(Number(given)) || 0)
    if (amount <= 0 || !PROFICIENCY_NAMES.includes(proficiency)) continue
    const gained = addExperience(character, proficiency, amount)
    got.push(`+${amount} ${proficiency}`)
    levels += levelText(proficiency, gained, character)
  }
  if (got.length === 0) return
  saveCharacter(character)
  lobby.news.push(`Experience from the fight for ${character.name || 'your character'}: ${got.join(', ')}.${levels}`)
}

/** Hands something the character brought has to someone else in the lobby: the GM's app passes it on. */
export function handTo(characterId: string, thing: Thing, count = 1) {
  if (gmConnection) send(gmConnection, { type: 'hand', characterId, thing, count })
}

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
