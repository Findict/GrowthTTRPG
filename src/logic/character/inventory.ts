import { armorLabel, describeArmor, findArmor } from '@/data/armors'
import { isId } from '@/data/ids'
import { findItem, ITEMS, STARTING_ITEMS } from '@/data/items'
import { findCard, isUnarmed, WEAPONS } from '@/data/weapons'
import { nameOf } from '@/logic/homebrew/homebrew'
import type { Carried, Character, EntryId, Gear, Item, Thing, Weapon } from '@/types'

// The inventory (Rules/Equipment/Inventory): everything a character has. What they wear and hold has a place of its own
// on the character (weapon, shield and armor); the rest is in their inventory, with how many of each. All of it counts
// towards what they can carry: as much weight as their Strength.
// A character's things only change in play: the GM gives them, they're found or handed over by someone else, and the
// player wears, holds or drops them. At character creation it's one weapon, a shield, armor and what everyone starts with.

/**
 * What a new character has in their inventory: what everyone starts with, and what comes with their weapon and shield.
 * Items that aren't in `data`, usually the data in use, are left out.
 */
export function startingInventory(
  { weapon, shield }: Pick<Character, 'weapon' | 'shield'>,
  data: { weapons: readonly Weapon[]; items: readonly Item[] } = { weapons: WEAPONS, items: ITEMS },
): Carried[] {
  const cards = data.weapons.filter((card) => card.id === weapon || card.id === shield)
  const all = [...STARTING_ITEMS, ...cards.flatMap((card) => card.bundle)]
  const ids = [...new Set(all.map(({ id }) => id))].filter((id) => data.items.some((item) => item.id === id))
  const total = (id: string) => all.reduce((sum, other) => sum + (other.id === id ? other.count : 0), 0)
  return ids.map((id) => ({ kind: 'items', id, count: total(id) }))
}

/** A draft has none of its own yet: what it would start with. */
export const inventoryOf = (character: Character): Carried[] =>
  Array.isArray(character.inventory) ? character.inventory : startingInventory(character)

/** The same for two of the same thing. */
export const thingKey = (thing: Thing) =>
  thing.kind === 'other' ? `other:${thing.name}\n${thing.description}` : `${thing.kind}:${thing.id}`

const sameThing = (a: Thing, b: Thing) => thingKey(a) === thingKey(b)

/** Without how many: what goes from one character to another. */
const oneOf = (thing: Thing): Thing =>
  thing.kind === 'other'
    ? { kind: 'other', name: thing.name, description: thing.description }
    : ({ kind: thing.kind, id: thing.id } as Thing)

/** A thing as it's shown. */
export interface ThingInfo {
  name: string
  icon: string
  description: string
  weight: number
}

/** What a thing is, in the data in use. One that isn't in it still has its name, and weighs nothing. */
export function describeThing(thing: Thing): ThingInfo {
  if (thing.kind === 'other') return { name: thing.name, icon: '📜', description: thing.description, weight: 0 }
  const name = nameOf(thing.kind, thing.id)
  if (thing.kind === 'items') {
    const item = findItem(thing.id)
    const medicine = item?.medicine ? `Makes one Medicine check ${item.medicine} easier.` : ''
    return { name, icon: '🎒', description: [item?.description, medicine].filter(Boolean).join(' '), weight: item?.weight ?? 0 }
  }
  if (thing.kind === 'armors') {
    const armor = findArmor(thing.id)
    const description = armor ? [armorLabel(armor.type), describeArmor(armor), armor.description].filter(Boolean).join(' · ') : ''
    return { name, icon: '🪖', description, weight: armor?.weight ?? 0 }
  }
  const card = findCard(thing.id)
  const hands = card ? `${card.hands} ${card.hands === 1 ? 'hand' : 'hands'}` : ''
  return {
    name,
    icon: card?.kind === 'shield' ? '🛡️' : '⚔️',
    description: card ? [card.proficiency, hands].join(' · ') : '',
    weight: card?.weight ?? 0,
  }
}

// ---------- Worn and held ----------

export type Slot = keyof Gear
const SLOTS: Slot[] = ['weapon', 'shield', 'armor']

/** What they wear and hold. No weapon is null: their fists are always with them. */
export const gearOf = (character: Character): Gear => ({
  weapon: isUnarmed(character.weapon) ? null : character.weapon,
  shield: character.shield ?? null,
  armor: character.armor ?? null,
})

const inSlot = (gear: Gear, slot: Slot): Thing | null => {
  if (slot === 'armor') return gear.armor && { kind: 'armors', id: gear.armor }
  const id = gear[slot]
  return id && { kind: 'weapons', id }
}

/** The things they wear and hold: weapon, shield, armor. */
export function wornThings(character: Character): { slot: Slot; thing: Thing }[] {
  const gear = gearOf(character)
  return SLOTS.flatMap((slot) => {
    const thing = inSlot(gear, slot)
    return thing ? [{ slot, thing }] : []
  })
}

/** Where a thing is worn or held. Null: it isn't something to wear or hold. */
export function slotOf(thing: Thing): Slot | null {
  if (thing.kind === 'armors') return 'armor'
  if (thing.kind !== 'weapons') return null
  const card = findCard(thing.id)
  return card && card.kind
}

/** Why they can't wear or hold it, or null when they can. */
export function cantEquip(character: Character, thing: Thing): string | null {
  if (slotOf(thing) !== 'shield') return null
  const weapon = isUnarmed(character.weapon) ? null : findCard(character.weapon)
  return weapon?.hands === 2 ? `Your ${weapon.name} takes 2 hands` : null
}

// ---------- Weight ----------

/** What everything they have weighs. */
export function weightOf(character: Character): number {
  const worn = wornThings(character).reduce((sum, { thing }) => sum + describeThing(thing).weight, 0)
  const carried = inventoryOf(character).reduce((sum, thing) => sum + describeThing(thing).weight * thing.count, 0)
  return Number((worn + carried).toFixed(2))
}

/** Whether that much more is too heavy for someone with this much room left. What weighs nothing never is. */
export const isTooHeavy = (weight: number, room: number) => weight > 0 && weight > room

/** How many of a thing they carry, besides one they wear or hold. */
export const countOf = (character: Character, thing: Thing): number =>
  inventoryOf(character).find((other) => sameThing(other, thing))?.count ?? 0

// ---------- Medical kits ----------

/** Medical kits of one kind, and how many there are. */
export interface KitStack {
  kit: Item
  count: number
}

/** The medical kits they carry, the weakest first. A Medicine check uses one up (Rules/Equipment/Medical Kits). */
export function kitsOf(character: Character): KitStack[] {
  return inventoryOf(character)
    .flatMap((thing) => {
      const kit = thing.kind === 'items' ? findItem(thing.id) : undefined
      return kit && kit.medicine > 0 ? [{ kit, count: thing.count }] : []
    })
    .sort((a, b) => a.kit.medicine - b.kit.medicine)
}

/** ", used 2 × Primitive medical kit", after what a check came to. */
export const usedKits = (kit: Item, count = 1) => `, used ${count} × ${kit.name}`

// ---------- Changes: on a copy of the character, saved after ----------

/** In play, what they started with is kept: a new character made from them starts with that. */
function keepStart(character: Character) {
  if (character.campaign && !character.startGear) character.startGear = gearOf(character)
}

export function addThing(character: Character, thing: Thing, count = 1) {
  const inventory = [...inventoryOf(character)]
  const at = inventory.findIndex((other) => sameThing(other, thing))
  if (at === -1) inventory.push({ ...oneOf(thing), count })
  else inventory[at] = { ...inventory[at], count: inventory[at].count + count }
  character.inventory = inventory
}

/** Takes this many out of the inventory. False: there aren't that many. */
function takeCarried(character: Character, thing: Thing, count = 1): boolean {
  const inventory = inventoryOf(character)
  const found = inventory.find((other) => sameThing(other, thing))
  if (!found || found.count < count) return false
  character.inventory = inventory.flatMap((other) => {
    if (other !== found) return [other]
    return other.count > count ? [{ ...other, count: other.count - count }] : []
  })
  return true
}

function setSlot(character: Character, slot: Slot, thing: Thing | null) {
  if (slot === 'armor') character.armor = thing?.kind === 'armors' ? thing.id : null
  else character[slot] = thing?.kind === 'weapons' ? thing.id : null
}

/** Whether they have it, or this many: in their inventory, or the one they wear or hold. */
export const hasThing = (character: Character, thing: Thing, count = 1) =>
  countOf(character, thing) >= count || (count === 1 && wornThings(character).some((worn) => sameThing(worn.thing, thing)))

/** Takes it away, or this many: out of the inventory, or else the one they wear or hold. False: they don't have that many. */
export function takeThing(character: Character, thing: Thing, count = 1): boolean {
  if (takeCarried(character, thing, count)) return true
  if (count > 1) return false
  const worn = wornThings(character).find((other) => sameThing(other.thing, thing))
  if (!worn) return false
  keepStart(character)
  setSlot(character, worn.slot, null)
  return true
}

/** What they wear or hold there goes into the inventory. */
export function putAway(character: Character, slot: Slot) {
  const thing = inSlot(gearOf(character), slot)
  if (!thing) return
  keepStart(character)
  setSlot(character, slot, null)
  addThing(character, thing)
}

/**
 * Wears or holds something from the inventory. What was there goes into the inventory, and so does a shield when the
 * weapon takes 2 hands. False: they can't.
 */
export function equip(character: Character, thing: Thing): boolean {
  const slot = slotOf(thing)
  if (!slot || cantEquip(character, thing) || !takeCarried(character, thing)) return false
  keepStart(character)
  putAway(character, slot)
  setSlot(character, slot, thing)
  if (slot === 'weapon' && thing.kind === 'weapons' && findCard(thing.id)?.hands === 2) putAway(character, 'shield')
  return true
}

/** Wears and holds what they did before, as far as they still have it. */
export function wearAgain(character: Character, before: Gear) {
  for (const slot of SLOTS) {
    if (gearOf(character)[slot] === before[slot]) continue
    const thing = inSlot(before, slot)
    if (thing) equip(character, thing)
    else putAway(character, slot)
  }
}

// ---------- From a save, or another browser ----------

/** A thing, checked. Null: it isn't one. */
export function readThing(value: unknown): Thing | null {
  if (typeof value !== 'object' || value === null) return null
  const { kind, id, name, description } = value as Record<string, unknown>
  if (kind === 'other') {
    const called = String(name ?? '').trim().slice(0, 80)
    return called ? { kind, name: called, description: String(description ?? '').trim().slice(0, 300) } : null
  }
  if (!isId(id)) return null
  if (kind === 'items') return { kind, id: id as EntryId<'items'> }
  if (kind === 'weapons') return { kind, id: id as EntryId<'weapons'> }
  return kind === 'armors' ? { kind, id: id as EntryId<'armors'> } : null
}

/** An inventory, checked. One from before there were inventories: what a character with their weapon starts with. */
export function readInventory(value: unknown, gear: Pick<Character, 'weapon' | 'shield'>): Carried[] {
  if (!Array.isArray(value)) return startingInventory(gear)
  return value.flatMap((one: unknown): Carried[] => {
    const thing = readThing(one)
    const count = Math.round(Number((one as Partial<Carried> | null)?.count))
    return thing ? [{ ...thing, count: count > 0 ? count : 1 }] : []
  })
}
