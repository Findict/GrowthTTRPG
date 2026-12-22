import {
  MINUTES_PER_TIME_UNIT,
  TRAINING_PASSED,
  TUTOR_COUNTS,
  TUTOR_GAP,
  TUTOR_GAP_TRAITS,
} from '@/data/rules'
import { toId } from '@/data/ids'
import { findArmor } from '@/data/armors'
import { describeWeight, findItem, ITEMS } from '@/data/items'
import { ALL_PROFICIENCIES, MAGIC_PROFICIENCIES } from '@/data/proficiencies'
import { findSpell, missingNeeds } from '@/data/spells'
import { findCard, WEAPONS } from '@/data/weapons'
import { rollDie } from '@/logic/character/dice'
import { inventoryOf, wornThings } from '@/logic/character/inventory'
import { endCombat, healWound, type CheckResult, type Condition } from '@/logic/character/wounds'
import { findName } from '@/logic/homebrew/homebrew'
import type { Character, CharacterSheet, DieSize, EntryId, Study, Thing } from '@/types'

// Downtime (Rules/World Systems/Down Time): time between adventures, in time units of 15 minutes. Every action costs
// one time unit. The GM prepares places to explore and plans downtimes; in a lobby the GM starts one, and players spend
// their time units on their own screens. What there is to study are items and weapons from the data (the game's, with
// the campaign's homebrew on top) that have a study: the GM puts them in a downtime, or the party finds them exploring.

// ---------- What the GM prepares (kept in the campaign) ----------

/** Something to find in a place: found once exploring there reaches its points. */
export interface PlaceItem {
  id: string
  name: string
  points: number
  /** What players read once it's found. */
  description: string
  /**
   * What it is from the data ("item:", "weapon:" or "armor:" and its id: see `studyKey`), or null for just a name and a
   * text. Once found, one with a study can be studied, in that downtime and the ones after.
   */
  link: string | null
  /** The character who took it, by name: it's in their inventory. */
  takenBy?: string
}

/** A place to explore. Its progress is kept, so the party can come back and explore further another time. */
export interface ExplorePlace {
  id: string
  name: string
  /** What players read. */
  description: string
  /** For the GM only. */
  secret: string
  /** A location from the campaign's lore, or none. */
  locationId: string | null
  /** Proficiencies that help: exploring adds the best one the character has. */
  skills: string[]
  items: PlaceItem[]
  /** Points of exploring made so far, by the whole party. */
  progress: number
}

/** Something to study: an item or a weapon card from the data, with a study. */
export interface StudyThing {
  /** "item:" or "weapon:", and its id. */
  key: string
  kind: 'item' | 'weapon'
  id: string
  name: string
  /** What players read before they study it. */
  description: string
  study: Study
  /** A weapon's actions that studying it unlocks. */
  hidden: string[]
}

export const studyKey = (kind: KeyParts['kind'], id: string) => `${kind}:${id}`

/** What a study key is about. In an older save it has a name ("weapon:Longsword"): then the id that belongs to it. */
type KeyParts =
  | { kind: 'item'; id: EntryId<'items'> }
  | { kind: 'weapon'; id: EntryId<'weapons'> }
  | { kind: 'armor'; id: EntryId<'armors'> }
function keyParts(key: string): KeyParts {
  const [kind, ...rest] = key.split(':')
  const value = rest.join(':')
  if (kind === 'item') return { kind, id: toId('items', value) }
  return kind === 'armor' ? { kind, id: toId('armors', value) } : { kind: 'weapon', id: toId('weapons', value) }
}

/** A study key from an older save, with an id instead of a name. */
export function toStudyKey(key: string): string {
  const { kind, id } = keyParts(key)
  return studyKey(kind, id)
}

/** The item or weapon a study key is about, in the data in use. Null when it's not there, or has nothing to study. */
export function findStudyThing(key: string): StudyThing | null {
  const { kind, id } = keyParts(key)
  // There's nothing to learn from armor.
  if (kind === 'armor') return null
  if (kind === 'item') {
    const item = findItem(id)
    if (!item?.study) return null
    const { name, study } = item
    const weight = item.weight ? describeWeight(item.weight) : ''
    return { key, kind, id, name, description: [item.description, weight].filter(Boolean).join(' · '), study, hidden: [] }
  }
  const card = findCard(id)
  if (!card?.study) return null
  const what = `${card.kind === 'shield' ? 'Shield' : 'Weapon'} card · ${card.proficiency}`
  const hidden = card.actions.filter((action) => action.hidden).map((action) => action.name)
  return { key, kind, id, name: card.name, description: what, study: card.study, hidden }
}

/** Every item and weapon in the data in use that can be studied, by name. */
export function studyableThings(): StudyThing[] {
  const keys = [
    ...ITEMS.filter((item) => item.study).map((item) => studyKey('item', item.id)),
    ...WEAPONS.filter((card) => card.study).map((card) => studyKey('weapon', card.id)),
  ]
  return keys
    .map(findStudyThing)
    .filter((thing): thing is StudyThing => thing !== null)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** What the item or weapon a link or study key is about is called. Undefined: it's nowhere (any more). */
export function linkName(key: string): string | undefined {
  const { kind, id } = keyParts(key)
  return findName(`${kind}s`, id)
}

/** "item Old locket", "weapon Longsword (not there)", "deleted item": what a link or study key is, for the GM's lists. */
export function describeLink(key: string): string {
  const { kind, id } = keyParts(key)
  const name = linkName(key)
  if (name === undefined) return `deleted ${kind}`
  const there = kind === 'item' ? findItem(id) : kind === 'armor' ? findArmor(id) : findCard(id)
  return `${kind} ${name}${there ? '' : ' (not there)'}`
}

/** Something found, as it goes into an inventory. */
export function thingOf(item: PlaceItem): Thing {
  if (!item.link) return { kind: 'other', name: item.name || 'Something', description: item.description }
  const { kind, id } = keyParts(item.link)
  return { kind: `${kind}s`, id } as Thing
}

/** Something to find in a place, by id, as it goes into an inventory. */
export function thingFound(downtime: CampaignDowntime, placeId: string, itemId: string): Thing | null {
  const item = downtime.places.find((place) => place.id === placeId)?.items.find((other) => other.id === itemId)
  return item ? thingOf(item) : null
}

/** A downtime planned ahead: how long, and what there is to explore and study. Started from the lobby. */
export interface DowntimePlan {
  id: string
  name: string
  /** Time units for each adventurer: one per 15 minutes. */
  units: number
  /** Ids of places. */
  places: string[]
  /** Study keys of items and weapons: see `studyKey`. */
  studies: string[]
  notes: string
}

// ---------- A downtime going on (kept in the campaign too, so a reload doesn't lose it) ----------

export interface DowntimeLogEntry {
  id: string
  at: string
  characterId: string
  characterName: string
  text: string
}

/** A student asks a party member to tutor them. When the tutor accepts, it costs them each a time unit. */
export interface TutorRequest {
  id: string
  studentId: string
  studentName: string
  tutorId: string
  tutorName: string
  proficiency: string
  /** The stat the student's check is on. */
  stat: string
  state: 'asked' | 'accepted' | 'declined' | 'done'
  /** The tutor's energy dice, once they accept. */
  tutorRoll: number[] | null
}

/** Healing or wounds treated for another character: their own device applies it to their health and wounds. */
export interface CareGiven {
  id: string
  fromName: string
  targetId: string
  kind: 'heal' | 'treat'
  amount: number
  applied: boolean
}

export interface RunningDowntime {
  id: string
  name: string
  units: number
  /** Time units left, by character id. A character who isn't in it yet has them all. */
  left: Record<string, number>
  places: string[]
  /** Study keys: the GM's picks, and items found while it goes on. */
  studies: string[]
  log: DowntimeLogEntry[]
  tutoring: TutorRequest[]
  care: CareGiven[]
  startedAt: string
}

export interface CampaignDowntime {
  places: ExplorePlace[]
  /** Who studied what, in this campaign: character ids by study key. */
  studied: Record<string, string[]>
  plans: DowntimePlan[]
  running: RunningDowntime | null
}

export const emptyDowntime = (): CampaignDowntime => ({ places: [], studied: {}, plans: [], running: null })

export const newPlace = (id: string): ExplorePlace => ({
  id,
  name: '',
  description: '',
  secret: '',
  locationId: null,
  skills: [],
  items: [],
  progress: 0,
})

export const newPlan = (id: string): DowntimePlan => ({ id, name: '', units: 8, places: [], studies: [], notes: '' })

/** How long that many time units take: "2 hours", "1 hour 15 minutes". */
export function describeLength(units: number): string {
  const total = units * MINUTES_PER_TIME_UNIT
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return [hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : '', minutes ? `${minutes} minutes` : '']
    .filter(Boolean)
    .join(' ')
}

/** "8 time units (2 hours)" */
export const describeUnits = (units: number) => `${units} time ${units === 1 ? 'unit' : 'units'} (${describeLength(units)})`

/** A campaign's downtime from storage: older saves have none, parts may be missing, and study keys may have names. */
export function toCampaignDowntime(value: unknown): CampaignDowntime {
  const raw = (value ?? {}) as Partial<CampaignDowntime>
  const list = <T>(items: unknown, fill: (item: Partial<T>) => T): T[] =>
    Array.isArray(items) ? items.filter((item) => typeof item === 'object' && item !== null).map(fill) : []
  const studied = typeof raw.studied === 'object' && raw.studied !== null ? raw.studied : {}
  return {
    places: list<ExplorePlace>(raw.places, (p) => ({
      ...newPlace(String(p.id)),
      ...p,
      items: (p.items ?? []).map((item) => ({ ...item, link: item.link ? toStudyKey(item.link) : null })),
    })),
    studied: Object.fromEntries(
      Object.entries(studied)
        .filter(([, ids]) => Array.isArray(ids))
        .map(([key, ids]) => [toStudyKey(key), ids]),
    ),
    plans: list<DowntimePlan>(raw.plans, (p) => ({
      ...newPlan(String(p.id)),
      ...p,
      studies: (p.studies ?? []).map(toStudyKey),
    })),
    running: raw.running
      ? {
          ...raw.running,
          studies: (raw.running.studies ?? []).map(toStudyKey),
          left: raw.running.left ?? {},
          log: raw.running.log ?? [],
          tutoring: raw.running.tutoring ?? [],
          care: raw.running.care ?? [],
        }
      : null,
  }
}

// ---------- Exploring ----------

/** The items found so far, from the cheapest. */
export function foundItems(place: ExplorePlace): PlaceItem[] {
  return place.items.filter((item) => item.points <= place.progress).sort((a, b) => a.points - b.points)
}

/** Items found while exploring, in any of the campaign's places, that can be studied: the party has them now. */
export function foundStudies(downtime: CampaignDowntime): string[] {
  const keys = downtime.places.flatMap((place) => foundItems(place).map((item) => item.link))
  return [...new Set(keys)].filter((key): key is string => key !== null && findStudyThing(key) !== null)
}

/** What these characters have on them that can be studied. */
export function carriedStudies(characters: readonly Character[]): string[] {
  const things = characters.flatMap((character) => [
    ...inventoryOf(character),
    ...wornThings(character).map(({ thing }) => thing),
  ])
  const keys = things.flatMap((thing) =>
    thing.kind === 'items' ? [studyKey('item', thing.id)] : thing.kind === 'weapons' ? [studyKey('weapon', thing.id)] : [],
  )
  return [...new Set(keys)].filter((key) => findStudyThing(key) !== null)
}

/** Every item found: there's nothing more there. A place with no items is never done. */
export function fullyExplored(place: ExplorePlace): boolean {
  return place.items.length > 0 && place.items.every((item) => item.points <= place.progress)
}

/** The best of the place's skills the character has, e.g. Perception 3. */
export function bestSkill(skills: string[], sheet: CharacterSheet): { name: string; level: number } | null {
  let best: { name: string; level: number } | null = null
  for (const name of skills) {
    const level = sheet.proficiencies[name] ?? 0
    if (level > 0 && (!best || level > best.level)) best = { name, level }
  }
  return best
}

// ---------- Rolling ----------

export interface EnergyRoll {
  dice: DieSize[]
  values: number[]
  total: number
}

/** All your energy dice: the ones you bought with levels. Bonus dice from traits are for fights. */
export function rollEnergy(dice: DieSize[]): EnergyRoll {
  const values = dice.map(rollDie)
  return { dice, values, total: values.reduce((sum, value) => sum + value, 0) }
}

/** "2d4: 3 + 4 = 7" */
export function describeEnergy(roll: EnergyRoll): string {
  if (roll.values.length === 0) return 'no dice: 0'
  if (roll.values.length === 1) return `d${roll.dice[0]}: ${roll.total}`
  return `${roll.values.join(' + ')} = ${roll.total}`
}

/** A stat, magic value or proficiency from the sheet, by name. */
export function valueOf(sheet: CharacterSheet, name: string): number {
  return (
    (sheet.stats as Record<string, number>)[name] ??
    (sheet.magic as Record<string, number>)[name] ??
    sheet.proficiencies[name] ??
    0
  )
}

// ---------- Training and tutoring ----------

/** The stats a proficiency's training check can be on. */
export function trainingStats(proficiency: string): string[] {
  return ALL_PROFICIENCIES.find((p) => p.name === proficiency)?.stats ?? []
}

/**
 * Why the character can't train a proficiency now, or null when they can. They need some of it already, and for a
 * kind of magic a prepared spell of it. (Weapons need the weapon at hand: that's for the table.)
 */
export function cantTrain(proficiency: string, sheet: CharacterSheet): string | null {
  if ((sheet.proficiencies[proficiency] ?? 0) === 0) return `You can't train ${proficiency} yet: learn it first, from a tutor or by studying.`
  if (MAGIC_PROFICIENCIES.includes(proficiency)) {
    // You must be able to cast its kind of magic: some charge in its colour, and a spell of it prepared.
    const colour = trainingStats(proficiency).find((stat) => valueOf(sheet, stat) === 0)
    if (colour) return `To train ${proficiency} you need to be able to cast ${colour}: yours is 0.`
    if (!sheet.spells.some((spell) => proficiency in spell.needs)) return `To train ${proficiency}, prepare a spell that needs it.`
  }
  return null
}

/** Experience from training: the energy roll three times over when the check passes, once when it doesn't. */
export function trainingExperience(roll: EnergyRoll, check: CheckResult): number {
  return roll.total * (check.passed ? TRAINING_PASSED : 1)
}

/** Experience from being tutored: yours as for training, plus the tutor's roll three times over. */
export function tutoredExperience(roll: EnergyRoll, check: CheckResult, tutorRoll: number[]): number {
  return trainingExperience(roll, check) + tutorRoll.reduce((sum, value) => sum + value, 0) * TUTOR_COUNTS
}

/** How many levels better than you a tutor must be: 3, less with Good Student or Gifted Talent. */
export function tutorGap(character: Character): number {
  return Math.min(TUTOR_GAP, ...character.traits.map((trait) => TUTOR_GAP_TRAITS[trait] ?? TUTOR_GAP))
}

// ---------- Spells ----------

/** Why the character can't learn a spell, or null when they can: they need what it needs, and not know it yet. */
export function cantLearn(id: EntryId<'spells'>, sheet: CharacterSheet): string | null {
  const spell = findSpell(id)
  if (!spell) return "It isn't in this campaign's data."
  if (sheet.known.some((known) => known.id === id)) return 'You know it already.'
  const missing = missingNeeds(spell, sheet)
  return missing.length ? `You need ${missing.join(', ')}.` : null
}

// ---------- Healing and treating wounds ----------

/** Healing: the full roll with a passed Medicine check, 1 with a failed one; resting heals a quarter, rounded up. */
export function healAmount(roll: EnergyRoll, how: 'medicine' | 'rest', check: CheckResult | null): number {
  if (how === 'rest') return Math.ceil(roll.total / 4)
  return check?.passed ? roll.total : 1
}

/**
 * Heals a character's health, up to its most. Down, it heals the wound first: healed to 0, they're back up with their
 * Constitution in health, as in a fight (Rules/Combat/Health and Wounds). Returns what happened, e.g. "+4 health".
 */
export function applyHealing(condition: Condition, amount: number, most: number, constitution: number): string {
  if (condition.dead) return 'nothing: they are dead'
  if (condition.down) {
    const before = condition.wound
    endCombat(condition, constitution)
    const { backUp } = healWound(condition, amount, constitution)
    return backUp ? `wound healed, back up with ${condition.health} health` : `wound ${before} → ${condition.wound}`
  }
  const before = condition.health
  condition.health = Math.min(most, condition.health + amount)
  return condition.health === before ? 'already at full health' : `health ${before} → ${condition.health}`
}

/**
 * Treats severe wounds for good: `amount` severity in all, the smallest wounds first, so as many as can be close for
 * good. Returns what happened, e.g. "2 severe wounds treated, one 3 → 1".
 */
export function applyTreatment(condition: Condition, amount: number): string {
  if (condition.severe.length === 0) return 'no severe wounds to treat'
  let left = amount
  let closed = 0
  const lessened: string[] = []
  for (const wound of [...condition.severe].sort((a, b) => a.severity - b.severity)) {
    if (left <= 0) break
    if (wound.severity <= left) {
      left -= wound.severity
      condition.severe = condition.severe.filter((w) => w.id !== wound.id)
      closed++
    } else {
      lessened.push(`one ${wound.severity} → ${wound.severity - left}`)
      wound.severity -= left
      left = 0
    }
  }
  const parts = [closed ? `${closed} severe ${closed === 1 ? 'wound' : 'wounds'} treated` : '', ...lessened]
  return parts.filter(Boolean).join(', ') || 'nothing treated'
}

// ---------- In a lobby: what players see, and what they send ----------
// The GM's browser keeps the downtime: time units left, the party's progress exploring, who studied what, tutoring and
// healing between characters. Each player's device rolls, and changes its own character: experience, spells, health.

/** A place, as players see it: no secrets, and only the items found. */
export interface PlaceView {
  id: string
  name: string
  description: string
  skills: string[]
  progress: number
  found: PlaceItem[]
  done: boolean
}

/** A thing to study, as one character sees it: what it gave, once they studied it. Never the GM's secret. */
export interface StudyView {
  /** The study key: "item:" or "weapon:", and its id. */
  key: string
  kind: 'item' | 'weapon'
  id: string
  name: string
  description: string
  check: string
  easier: number
  studied: boolean
  reward: string
  /** Experience it gave, by proficiency. */
  experience: Record<string, number>
  spells: EntryId<'spells'>[]
  /** A weapon's hidden actions it unlocked. */
  unlocked: string[]
}

/** Another character in the downtime: for tutoring, healing and learning spells from each other. */
export interface PartyMember {
  id: string
  name: string
  left: number
  proficiencies: Record<string, number>
  /** Spells they know: others can learn them from them. */
  known: EntryId<'spells'>[]
  /** Weapon cards they studied, in any campaign. */
  studiedWeapons: EntryId<'weapons'>[]
}

/** The downtime, for one player: about the character they brought. */
export interface DowntimeInfo {
  id: string
  name: string
  units: number
  characterId: string | null
  left: number
  places: PlaceView[]
  studies: StudyView[]
  /** Everyone in it but them. */
  party: PartyMember[]
  /** Tutoring they asked for or were asked for. */
  tutoring: TutorRequest[]
  /** Healing and treatment others gave them, not yet put on their health and wounds. */
  care: CareGiven[]
  /** The party's actions, oldest first. */
  log: DowntimeLogEntry[]
}

/** From a player, about the character they brought. Most cost time: see `unitsFor`. */
export type DowntimeAct =
  /** Left out, `units` is 1. */
  | { kind: 'spend'; downtimeId: string; text: string; units?: number }
  /** A roll for each time unit, and the skill of the place that adds to each. It stops once something is found. */
  | { kind: 'explore'; downtimeId: string; placeId: string; rolls: number[]; skill: { name: string; level: number } | null }
  /** Something found there goes into their inventory. */
  | { kind: 'take'; downtimeId: string; placeId: string; itemId: string }
  | { kind: 'study'; downtimeId: string; studyKey: string; passed: boolean; text: string }
  | { kind: 'care'; downtimeId: string; targetId: string; care: 'heal' | 'treat'; amount: number; text: string }
  | { kind: 'cared'; downtimeId: string; careId: string }
  | { kind: 'tutor-ask'; downtimeId: string; tutorId: string; proficiency: string; stat: string }
  | { kind: 'tutor-cancel'; downtimeId: string; requestId: string }
  | { kind: 'tutor-answer'; downtimeId: string; requestId: string; accepted: boolean; roll: number[] }
  | { kind: 'tutored'; downtimeId: string; requestId: string; text: string }

/** The time units an act can take from the character. Tutoring takes one from both when the tutor accepts. */
export function unitsFor(act: DowntimeAct): number {
  if (act.kind === 'spend') return Math.max(1, Math.round(Number(act.units ?? 1)) || 1)
  if (act.kind === 'explore') return Math.max(1, Array.isArray(act.rolls) ? act.rolls.length : 0)
  return act.kind === 'study' || act.kind === 'care' ? 1 : 0
}

/** " for 3 time units"; nothing for one. */
export const forUnits = (units: number) => (units > 1 ? ` for ${units} time units` : '')

/** "7", "7 and 5", "7, 5 and 6" */
export const listRolls = (rolls: readonly number[]) =>
  rolls.length < 2 ? `${rolls[0] ?? 0}` : `${rolls.slice(0, -1).join(', ')} and ${rolls.at(-1)}`

/** At most this many log entries are kept. */
const LOG_LENGTH = 200

export function unitsLeft(running: RunningDowntime, characterId: string): number {
  return running.left[characterId] ?? running.units
}

/** A character in the downtime, for the others. */
export function partyMember(running: RunningDowntime, character: Character, sheet: CharacterSheet): PartyMember {
  return {
    id: character.id,
    name: character.name || 'Unnamed',
    left: unitsLeft(running, character.id),
    proficiencies: { ...sheet.proficiencies },
    known: sheet.known.map((spell) => spell.id),
    studiedWeapons: [...(character.studiedWeapons ?? [])],
  }
}

/** Whether a character studied something: in this campaign, or (a weapon) anywhere. */
export function hasStudied(downtime: CampaignDowntime, key: string, member: PartyMember | undefined): boolean {
  if (!member) return false
  if (downtime.studied[key]?.includes(member.id)) return true
  const { kind, id } = keyParts(key)
  return kind === 'weapon' && member.studiedWeapons.includes(id)
}

/** What one player sees of the downtime going on, for the character they brought. */
export function downtimeInfo(
  downtime: CampaignDowntime,
  characterId: string | null,
  party: PartyMember[],
): DowntimeInfo | null {
  const running = downtime.running
  if (!running) return null
  const places = running.places
    .map((id) => downtime.places.find((place) => place.id === id))
    .filter((place): place is ExplorePlace => place !== undefined)
    .map((place) => ({
      id: place.id,
      name: place.name,
      description: place.description,
      skills: place.skills,
      progress: place.progress,
      found: foundItems(place),
      done: fullyExplored(place),
    }))
  const me = party.find((member) => member.id === characterId)
  const studies = running.studies
    .map(findStudyThing)
    .filter((thing): thing is StudyThing => thing !== null)
    .map((thing): StudyView => {
      const studied = hasStudied(downtime, thing.key, me)
      return {
        key: thing.key,
        kind: thing.kind,
        id: thing.id,
        name: thing.name,
        description: thing.description,
        check: thing.study.check,
        easier: thing.study.easier,
        studied,
        reward: studied ? thing.study.reward : '',
        experience: studied ? thing.study.experience : {},
        spells: studied ? thing.study.spells : [],
        unlocked: studied ? thing.hidden : [],
      }
    })
  const mine = (request: TutorRequest) => request.studentId === characterId || request.tutorId === characterId
  return {
    id: running.id,
    name: running.name,
    units: running.units,
    characterId,
    left: characterId ? unitsLeft(running, characterId) : 0,
    places,
    studies,
    party: party.filter((member) => member.id !== characterId),
    tutoring: characterId ? running.tutoring.filter(mine) : [],
    care: characterId ? running.care.filter((care) => care.targetId === characterId && !care.applied) : [],
    log: running.log.slice(-50),
  }
}

/**
 * The GM's browser takes in a player's act: takes the time unit, writes it down, and changes what it changes (the
 * place explored, who studied what, tutoring, healing for someone else). Returns false when it can't be done, e.g.
 * no time units left: then nothing changes.
 */
export function applyAct(
  downtime: CampaignDowntime,
  who: { id: string; name: string },
  act: DowntimeAct,
  party: PartyMember[],
  newId: () => string,
): boolean {
  const running = downtime.running
  if (!running || act.downtimeId !== running.id) return false
  const log = (characterId: string, characterName: string, text: string) => {
    running.log.push({ id: newId(), at: new Date().toISOString(), characterId, characterName, text: text.slice(0, 500) })
    if (running.log.length > LOG_LENGTH) running.log.splice(0, running.log.length - LOG_LENGTH)
  }
  const spendFrom = (id: string, units = 1) => (running.left[id] = unitsLeft(running, id) - units)
  const nameOf = (id: string) => party.find((member) => member.id === id)?.name ?? 'Someone'

  if (unitsLeft(running, who.id) < unitsFor(act)) return false

  switch (act.kind) {
    case 'spend':
      spendFrom(who.id, unitsFor(act))
      log(who.id, who.name, act.text)
      return true
    case 'explore': {
      const place = downtime.places.find((p) => p.id === act.placeId)
      if (!place || !running.places.includes(place.id) || fullyExplored(place)) return false
      const whole = (n: unknown) => Math.max(0, Math.round(Number(n) || 0))
      const level = whole(act.skill?.level)
      const before = foundItems(place).length
      const from = place.progress
      const used: number[] = []
      for (const roll of Array.isArray(act.rolls) ? act.rolls : []) {
        used.push(whole(roll))
        place.progress += whole(roll) + level
        // Something found: they can decide what to do now, with the time they have left.
        if (foundItems(place).length > before) break
      }
      if (used.length === 0) return false
      const found = foundItems(place).slice(before)
      spendFrom(who.id, used.length)
      const skill = level ? `, + ${act.skill?.name} ${level}${used.length > 1 ? ' each' : ''}` : ''
      log(
        who.id,
        who.name,
        `Explored ${place.name}${forUnits(used.length)}: rolled ${listRolls(used)}${skill}: ${place.progress - from} progress.`,
      )
      for (const item of found) {
        log(who.id, who.name, `Found in ${place.name}: ${item.name}`)
        // Something to study: the party can, from now on.
        if (item.link && findStudyThing(item.link) && !running.studies.includes(item.link)) {
          running.studies.push(item.link)
          log(who.id, who.name, `${item.name} can be studied.`)
        }
      }
      if (found.length && fullyExplored(place)) log(who.id, who.name, `${place.name} is fully explored.`)
      return true
    }
    case 'take': {
      const place = downtime.places.find((p) => p.id === act.placeId && running.places.includes(p.id))
      const item = place && foundItems(place).find((other) => other.id === act.itemId)
      if (!item || item.takenBy) return false
      item.takenBy = who.name
      log(who.id, who.name, `Took ${item.name} from ${place.name}.`)
      return true
    }
    case 'study': {
      const key = String(act.studyKey)
      if (!running.studies.includes(key) || !findStudyThing(key)) return false
      if (act.passed) {
        const ids = downtime.studied[key] ?? []
        if (!ids.includes(who.id)) downtime.studied[key] = [...ids, who.id]
      }
      spendFrom(who.id)
      log(who.id, who.name, act.text)
      return true
    }
    case 'care': {
      if (!party.some((member) => member.id === act.targetId)) return false
      spendFrom(who.id)
      const amount = Math.max(0, Math.round(Number(act.amount) || 0))
      if (amount > 0) {
        running.care.push({ id: newId(), fromName: who.name, targetId: act.targetId, kind: act.care, amount, applied: false })
      }
      log(who.id, who.name, act.text)
      return true
    }
    case 'cared': {
      const care = running.care.find((c) => c.id === act.careId && c.targetId === who.id)
      if (!care) return false
      care.applied = true
      return true
    }
    case 'tutor-ask': {
      if (!party.some((member) => member.id === act.tutorId) || act.tutorId === who.id) return false
      running.tutoring.push({
        id: newId(),
        studentId: who.id,
        studentName: who.name,
        tutorId: act.tutorId,
        tutorName: nameOf(act.tutorId),
        proficiency: String(act.proficiency),
        stat: String(act.stat),
        state: 'asked',
        tutorRoll: null,
      })
      log(who.id, who.name, `Asked ${nameOf(act.tutorId)} to tutor them in ${act.proficiency}.`)
      return true
    }
    case 'tutor-cancel': {
      const request = running.tutoring.find((r) => r.id === act.requestId && r.studentId === who.id)
      if (!request || request.state !== 'asked') return false
      running.tutoring = running.tutoring.filter((r) => r !== request)
      return true
    }
    case 'tutor-answer': {
      const request = running.tutoring.find((r) => r.id === act.requestId && r.tutorId === who.id)
      if (!request || request.state !== 'asked') return false
      if (!act.accepted) {
        request.state = 'declined'
        log(who.id, who.name, `Can't tutor ${request.studentName} in ${request.proficiency} now.`)
        return true
      }
      if (unitsLeft(running, request.tutorId) < 1 || unitsLeft(running, request.studentId) < 1) return false
      spendFrom(request.tutorId)
      spendFrom(request.studentId)
      request.state = 'accepted'
      request.tutorRoll = (Array.isArray(act.roll) ? act.roll : []).map((n) => Math.max(0, Math.round(Number(n) || 0)))
      log(who.id, who.name, `Tutors ${request.studentName} in ${request.proficiency}: rolled ${request.tutorRoll.join(' + ')}.`)
      return true
    }
    case 'tutored': {
      const request = running.tutoring.find((r) => r.id === act.requestId && r.studentId === who.id)
      if (!request || request.state !== 'accepted') return false
      request.state = 'done'
      log(who.id, who.name, act.text)
      return true
    }
  }
}
