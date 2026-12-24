import { reactive, ref, watch } from 'vue'
import { findSpell } from '@/data/spells'
import { addExperience, computeSheet, knownSpells, newId } from '@/logic/character/character'
import { kitsOf, takeThing, usedKits } from '@/logic/character/inventory'
import {
  applyHealing,
  applyTreatment,
  bestSkill,
  cantLearn,
  cantTrain,
  describeEnergy,
  forUnits,
  healAmount,
  listRolls,
  rollEnergy,
  toStudyKey,
  trainingExperience,
  tutoredExperience,
  tutorGap,
  unitsFor,
  valueOf,
  type DowntimeAct,
  type DowntimeInfo,
  type PlaceView,
  type StudyView,
  type TutorRequest,
} from './downtime'
import { nameOf } from '@/logic/homebrew/homebrew'
import { sendDowntimeAct } from '@/logic/lobby/joinDowntime'
import { joined } from '@/logic/lobby/joinState'
import { useCondition } from '@/logic/character/playState'
import { changeCharacter, useCharacters } from '@/logic/character/storage'
import { describeCheck, rollCheck, type CheckResult, type Condition } from '@/logic/character/wounds'
import type { Character, CharacterSheet, EntryId } from '@/types'

// Downtime, as a player: the actions, rolled on this device with the character brought to the lobby. Each one costs
// a time unit, or more when it goes on for longer, which the GM's browser takes. What an action changes about the character (experience, spells, health
// and wounds) is saved here; the rest (exploring, who studied what) the GM's browser keeps.
// Results from others come in here too: a tutor's roll, healing given. They're put on the character once.

const { find: findCharacter } = useCharacters()

/** What this player's actions did, newest first: shown on the downtime screen. */
export const results = reactive<{ id: string; text: string }[]>([])

/** An act was sent and the GM's browser hasn't answered yet: wait before the next. */
export const waiting = ref(false)

function note(text: string) {
  results.unshift({ id: newId(), text })
  if (results.length > 40) results.length = 40
}

/** Exploring: what it did comes with the GM's answer, in the log. Its entries from before, by id. Null: not exploring. */
let logBefore: Set<string> | null = null

// The downtime changed: the GM's browser answered.
watch(
  () => joined.value?.downtime,
  (info) => {
    waiting.value = false
    if (!logBefore || !info) return
    const mine = info.log.filter((entry) => entry.characterId === info.characterId && !logBefore?.has(entry.id))
    if (!mine.length) return
    logBefore = null
    note(mine.map((entry) => entry.text).join(' '))
  },
)

interface Context {
  info: DowntimeInfo
  character: Character
  sheet: CharacterSheet
}

/** The downtime, the character brought, and its numbers. Null when not in a downtime with a character. */
export function downtimeContext(): Context | null {
  const lobby = joined.value
  const info = lobby?.downtime
  const character = lobby?.characterId ? findCharacter(lobby.characterId) : undefined
  if (!info || !character || info.characterId !== character.id) return null
  return { info, character, sheet: computeSheet(character) }
}

/** Sends an act that costs time, and notes what it did. False: not enough time left, or not connected. */
function spendOn(context: Context, act: DowntimeAct, text: string): boolean {
  if (context.info.left < unitsFor(act) || waiting.value) return false
  if (!sendDowntimeAct(act)) return false
  waiting.value = true
  if (text) note(text)
  return true
}

/** The time units there really are for it, of the ones asked. */
const within = (context: Context, units: number) => Math.min(context.info.left, Math.max(1, Math.round(units)))

/** "d20 5 vs Strength 4: failed" for one check, "passed 2 of 3 Strength checks" for more. */
const describeChecks = (checks: readonly CheckResult[], name: string) =>
  checks.length === 1
    ? describeCheck(checks[0], name)
    : `passed ${checks.filter((check) => check.passed).length} of ${checks.length} ${name} checks`

/** "Swords +1, now 4" for each level gained. */
function levelText(proficiency: string, levels: number, character: Character): string {
  if (!levels) return ''
  return ` ${proficiency} goes up${levels > 1 ? ` ${levels} levels` : ''}, to ${computeSheet(character).proficiencies[proficiency]}!`
}

/** Adds experience and saves; returns the text for any levels gained. */
function giveExperience(id: string, proficiency: string, amount: number): string {
  let text = ''
  changeCharacter(id, (character) => {
    const levels = addExperience(character, proficiency, amount)
    text = levelText(proficiency, levels, character)
  })
  return text
}

// ---------- Exploring and studying ----------

/** For this many time units, or until something is found: the GM's browser knows when. */
export function explore(place: PlaceView, units = 1): boolean {
  const context = downtimeContext()
  if (!context || place.done) return false
  const rolls = Array.from({ length: within(context, units) }, () => rollEnergy(context.character.dice).total)
  const skill = bestSkill(place.skills, context.sheet)
  if (!spendOn(context, { kind: 'explore', downtimeId: context.info.id, placeId: place.id, rolls, skill }, '')) return false
  logBefore = new Set(context.info.log.map((entry) => entry.id))
  return true
}

/** Takes something found in a place: it goes into their inventory. It costs no time. */
export function take(place: PlaceView, itemId: string): boolean {
  const context = downtimeContext()
  if (!context || waiting.value) return false
  waiting.value = sendDowntimeAct({ kind: 'take', downtimeId: context.info.id, placeId: place.id, itemId })
  return waiting.value
}

export function study(thing: StudyView): boolean {
  const context = downtimeContext()
  if (!context || thing.studied) return false
  const check = rollCheck(valueOf(context.sheet, thing.check), thing.easier)
  const text = `Studied ${thing.name}: ${describeCheck(check, thing.check)}.${check.passed ? '' : ' Nothing this time.'}`
  return spendOn(context, { kind: 'study', downtimeId: context.info.id, studyKey: thing.key, passed: check.passed, text }, text)
}

// What a thing gives comes with the GM's answer, once it's marked studied for this character: its experience is put
// on the character once, and a weapon's hidden actions are unlocked. (Not again in a later downtime or another
// campaign: the key has neither in it.)
watch(
  () => joined.value?.downtime?.studies.filter((s) => s.studied).map((s) => s.key) ?? [],
  () => {
    const context = downtimeContext()
    if (!context) return
    for (const thing of context.info.studies) {
      const key = `study/${thing.key}/${context.character.id}`
      if (!thing.studied || isDone(key)) continue
      markDone(key)
      if (thing.reward) note(`${thing.name}: ${thing.reward}`)
      for (const [proficiency, amount] of Object.entries(thing.experience ?? {})) {
        const levels = giveExperience(context.character.id, proficiency, amount)
        note(`${thing.name}: +${amount} ${proficiency} experience.${levels}`)
      }
      if (thing.kind === 'weapon') {
        changeCharacter(context.character.id, (character) => {
          character.studiedWeapons = [...new Set([...(character.studiedWeapons ?? []), thing.id as EntryId<'weapons'>])]
        })
        if (thing.unlocked.length) note(`${thing.name}: you can use ${thing.unlocked.join(', ')} now.`)
      }
    }
  },
)

// ---------- Training and tutoring ----------

/** For this many time units: a roll and a check for each. */
export function train(proficiency: string, stat: string, units = 1): boolean {
  const context = downtimeContext()
  if (!context || cantTrain(proficiency, context.sheet)) return false
  const length = within(context, units)
  const turns = Array.from({ length }, () => ({
    roll: rollEnergy(context.character.dice),
    check: rollCheck(valueOf(context.sheet, stat)),
  }))
  const experience = turns.reduce((sum, { roll, check }) => sum + trainingExperience(roll, check), 0)
  const rolled = length === 1 ? describeEnergy(turns[0].roll) : listRolls(turns.map(({ roll }) => roll.total))
  const checked = describeChecks(turns.map(({ check }) => check), stat)
  const text = `Trained ${proficiency}${forUnits(length)}: rolled ${rolled}, ${checked}: +${experience} experience.`
  if (!spendOn(context, { kind: 'spend', downtimeId: context.info.id, text, units: length }, text)) return false
  const levels = giveExperience(context.character.id, proficiency, experience)
  if (levels) note(levels.trim())
  return true
}

/** Party members who can tutor the character in a proficiency: enough levels better. The best first. */
export function possibleTutors(proficiency: string): { id: string; name: string; level: number }[] {
  const context = downtimeContext()
  if (!context) return []
  const needed = (context.sheet.proficiencies[proficiency] ?? 0) + tutorGap(context.character)
  return context.info.party
    .filter((member) => (member.proficiencies[proficiency] ?? 0) >= needed)
    .map((member) => ({ id: member.id, name: member.name, level: member.proficiencies[proficiency] ?? 0 }))
    .sort((a, b) => b.level - a.level)
}

export function askTutor(tutorId: string, proficiency: string, stat: string): boolean {
  const context = downtimeContext()
  if (!context || context.info.left < 1) return false
  return sendDowntimeAct({ kind: 'tutor-ask', downtimeId: context.info.id, tutorId, proficiency, stat })
}

export function cancelAsk(request: TutorRequest): boolean {
  const context = downtimeContext()
  return !!context && sendDowntimeAct({ kind: 'tutor-cancel', downtimeId: context.info.id, requestId: request.id })
}

/** Time units the student of a tutoring request has left. */
export function studentLeft(request: TutorRequest): number {
  return downtimeContext()?.info.party.find((member) => member.id === request.studentId)?.left ?? 0
}

/** The tutor's answer. Accepting rolls their energy dice: it costs them a time unit, and the student one. */
export function answerTutor(request: TutorRequest, accepted: boolean): boolean {
  const context = downtimeContext()
  if (!context) return false
  if (!accepted) return sendDowntimeAct({ kind: 'tutor-answer', downtimeId: context.info.id, requestId: request.id, accepted, roll: [] })
  if (context.info.left < 1 || studentLeft(request) < 1) return false
  const roll = rollEnergy(context.character.dice)
  if (!sendDowntimeAct({ kind: 'tutor-answer', downtimeId: context.info.id, requestId: request.id, accepted, roll: roll.values })) {
    return false
  }
  waiting.value = true
  note(`Tutored ${request.studentName} in ${request.proficiency}: rolled ${describeEnergy(roll)}.`)
  return true
}

// A tutor accepted: the student rolls their dice and check, and gets the experience. Once.
watch(
  () => joined.value?.downtime?.tutoring.filter((r) => r.state === 'accepted') ?? [],
  (accepted) => {
    const context = downtimeContext()
    if (!context) return
    for (const request of accepted) {
      const key = `${context.info.id}/tutored/${request.id}`
      if (request.studentId !== context.character.id || isDone(key)) continue
      markDone(key)
      const roll = rollEnergy(context.character.dice)
      const check = rollCheck(valueOf(context.sheet, request.stat))
      const experience = tutoredExperience(roll, check, request.tutorRoll ?? [])
      const text =
        `Tutored by ${request.tutorName} in ${request.proficiency}: rolled ${describeEnergy(roll)}, ` +
        `${describeCheck(check, request.stat)}; ${request.tutorName} rolled ${(request.tutorRoll ?? []).join(' + ') || '0'}: ` +
        `+${experience} experience.`
      const levels = giveExperience(context.character.id, request.proficiency, experience)
      note(text + levels)
      sendDowntimeAct({ kind: 'tutored', downtimeId: context.info.id, requestId: request.id, text: text + levels })
    }
  },
)

// ---------- Healing and treating wounds ----------

/** The medical kits for the checks of one action: the picked kind, one for each check, while they last. */
function kitSupply(character: Character, picked: EntryId<'items'> | null) {
  const stack = kitsOf(character).find(({ kit }) => kit.id === picked)
  let used = 0
  return {
    /** How much easier the next check is: it uses one up. */
    next() {
      if (!stack || used === stack.count) return 0
      used++
      return stack.kit.medicine
    },
    text: () => (stack && used ? usedKits(stack.kit, used) : ''),
    /** Takes the used ones out of the inventory, once the action went through. */
    takeUsed() {
      if (!stack || !used) return
      changeCharacter(character.id, (copy) => takeThing(copy, { kind: 'items', id: stack.kit.id }, used))
    },
  }
}

/** Nothing left to heal: at full health. Severe wounds are treated apart. */
export const isHealed = (condition: Condition, most: number) => condition.dead || (!condition.down && condition.health >= most)

/**
 * Heals the character or someone else: with Medicine, or by resting (only yourself). Yourself, for this many time units,
 * or until you're at full health. `kit`: the medical kit to use for each Medicine check.
 */
export function heal(targetId: string | null, how: 'medicine' | 'rest', units = 1, kit: EntryId<'items'> | null = null): boolean {
  const context = downtimeContext()
  if (!context) return false
  const { character, sheet, info } = context
  const medicine = sheet.proficiencies.Medicine ?? 0
  if (how === 'medicine' && medicine === 0) return false
  const mine = useCondition(character.id, sheet.health)
  const kits = kitSupply(character, kit)
  const once = () => {
    const roll = rollEnergy(character.dice)
    const check = how === 'medicine' ? rollCheck(medicine, kits.next()) : null
    return { roll, check, amount: healAmount(roll, how, check) }
  }
  const target = targetId ? info.party.find((member) => member.id === targetId) : undefined
  if (target) {
    const { roll, check, amount } = once()
    const checked = check ? `, ${describeCheck(check, 'Medicine')}` : ''
    const text = `Healed ${target.name}: rolled ${describeEnergy(roll)}${checked}${kits.text()}: ${amount} health.`
    if (!spendOn(context, { kind: 'care', downtimeId: info.id, targetId: target.id, care: 'heal', amount, text }, text)) return false
    kits.takeUsed()
    return true
  }
  const condition = { ...mine, severe: [...mine.severe] }
  const now = () => (condition.down ? `wound ${condition.wound}` : `health ${condition.health}`)
  const before = now()
  const turns: ReturnType<typeof once>[] = []
  while (turns.length < within(context, units) && !isHealed(condition, sheet.health)) {
    const turn = once()
    turns.push(turn)
    applyHealing(condition, turn.amount, sheet.health, sheet.stats.Constitution)
  }
  if (turns.length === 0) return false
  const checks = turns.flatMap(({ check }) => check ?? [])
  const rolled = turns.length === 1 ? describeEnergy(turns[0].roll) : listRolls(turns.map(({ roll }) => roll.total))
  const text =
    `${how === 'rest' ? 'Rested' : 'Healed themselves'}${forUnits(turns.length)}: rolled ${rolled}` +
    `${checks.length ? `, ${describeChecks(checks, 'Medicine')}` : ''}${kits.text()}: ${before} → ${now()}.`
  if (!spendOn(context, { kind: 'spend', downtimeId: info.id, text, units: turns.length }, text)) return false
  Object.assign(mine, condition)
  kits.takeUsed()
  return true
}

/**
 * Treats severe wounds for good: a Medicine check, then the energy roll is how much severity. Your own, for this many
 * time units, or until there are none left. `kit`: the medical kit to use for each check.
 */
export function treat(targetId: string | null, units = 1, kit: EntryId<'items'> | null = null): boolean {
  const context = downtimeContext()
  if (!context) return false
  const { character, sheet, info } = context
  const medicine = sheet.proficiencies.Medicine ?? 0
  if (medicine === 0) return false
  const mine = useCondition(character.id, sheet.health)
  const kits = kitSupply(character, kit)
  const once = () => {
    const check = rollCheck(medicine, kits.next())
    const roll = check.passed ? rollEnergy(character.dice) : null
    return { check, roll, amount: roll?.total ?? 0 }
  }
  const target = targetId ? info.party.find((member) => member.id === targetId) : undefined
  if (target) {
    const { check, roll, amount } = once()
    const rolled = roll ? `, rolled ${describeEnergy(roll)}` : ''
    const came = amount ? `${amount} severity` : 'nothing treated'
    const text = `Treated ${target.name}'s wounds: ${describeCheck(check, 'Medicine')}${kits.text()}${rolled}: ${came}.`
    if (!spendOn(context, { kind: 'care', downtimeId: info.id, targetId: target.id, care: 'treat', amount, text }, text)) return false
    kits.takeUsed()
    return true
  }
  const condition = { ...mine, severe: mine.severe.map((wound) => ({ ...wound })) }
  const turns: ReturnType<typeof once>[] = []
  while (turns.length < within(context, units) && condition.severe.length) {
    const turn = once()
    turns.push(turn)
    if (turn.amount) applyTreatment(condition, turn.amount)
  }
  if (turns.length === 0) return false
  const rolls = turns.flatMap(({ roll }) => roll?.total ?? [])
  const left = condition.severe.map((wound) => wound.severity).join(', ')
  const outcome = !rolls.length ? 'nothing treated' : left ? `severe wounds left: ${left}` : 'no severe wounds left'
  const text =
    `Treated their own wounds${forUnits(turns.length)}: ${describeChecks(turns.map(({ check }) => check), 'Medicine')}` +
    `${kits.text()}${rolls.length ? `, rolled ${listRolls(rolls)}` : ''}: ${outcome}.`
  if (!spendOn(context, { kind: 'spend', downtimeId: info.id, text, units: turns.length }, text)) return false
  Object.assign(mine, condition)
  kits.takeUsed()
  return true
}

// Healing and treatment someone gave this character: put on their health and wounds, once.
watch(
  () => joined.value?.downtime?.care ?? [],
  (care) => {
    const context = downtimeContext()
    if (!context) return
    for (const given of care) {
      const key = `${context.info.id}/care/${given.id}`
      if (given.targetId !== context.character.id || isDone(key)) continue
      markDone(key)
      const condition = useCondition(context.character.id, context.sheet.health)
      const outcome =
        given.kind === 'heal'
          ? applyHealing(condition, given.amount, context.sheet.health, context.sheet.stats.Constitution)
          : applyTreatment(condition, given.amount)
      note(`${given.fromName} ${given.kind === 'heal' ? 'healed you' : 'treated your wounds'}: ${outcome}.`)
      sendDowntimeAct({ kind: 'cared', downtimeId: context.info.id, careId: given.id })
    }
  },
)

// ---------- Spells ----------

/** A spell the character could learn, and where from. */
export interface LearnableSpell {
  id: EntryId<'spells'>
  name: string
  from: string[]
  progress: number
  learnTime: number
  cant: string | null
}

/** Spells the character could learn now, and where from: things they studied, and party members who know them. */
export function learnableSpells(): LearnableSpell[] {
  const context = downtimeContext()
  if (!context) return []
  const sources = new Map<EntryId<'spells'>, string[]>()
  const addSource = (spell: EntryId<'spells'>, from: string) => sources.set(spell, [...(sources.get(spell) ?? []), from])
  for (const thing of context.info.studies) if (thing.studied) for (const spell of thing.spells) addSource(spell, thing.name)
  for (const member of context.info.party) for (const spell of member.known) addSource(spell, member.name)
  const known = new Set(knownSpells(context.character))
  // Started before, from a source that isn't here now: shown, but can't go on.
  for (const id of Object.keys(context.character.learning ?? {}) as EntryId<'spells'>[]) if (!sources.has(id)) sources.set(id, [])
  return [...sources]
    .filter(([id]) => !known.has(id))
    .map(([id, from]) => ({
      id,
      name: nameOf('spells', id),
      from,
      progress: context.character.learning?.[id] ?? 0,
      learnTime: findSpell(id)?.learnTime ?? 0,
      cant: from.length ? cantLearn(id, context.sheet) : 'Nobody here to learn it from.',
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** For this many time units, or until it's learned. */
export function learn(id: EntryId<'spells'>, units = 1): boolean {
  const context = downtimeContext()
  const spell = findSpell(id)
  if (!context || !spell || cantLearn(id, context.sheet)) return false
  const { name } = spell
  const before = context.character.learning?.[id] ?? 0
  const length = Math.max(1, Math.min(within(context, units), spell.learnTime - before))
  const progress = before + length
  const learned = progress >= spell.learnTime
  const text = learned
    ? `Learned ${name}! They know it now, and can prepare it.`
    : `Learning ${name}: ${progress} of ${spell.learnTime} time units.`
  if (!spendOn(context, { kind: 'spend', downtimeId: context.info.id, text, units: length }, text)) return false
  changeCharacter(context.character.id, (character) => {
    const learning = { ...(character.learning ?? {}) }
    if (learned) {
      delete learning[id]
      character.known = [...new Set([...(character.known ?? []), id])]
    } else {
      learning[id] = progress
    }
    character.learning = learning
  })
  return true
}

/** Changes the whole set of prepared spells, for one time unit. */
export function prepare(spells: EntryId<'spells'>[]): boolean {
  const context = downtimeContext()
  if (!context || spells.length > context.sheet.spellSlots) return false
  const text = spells.length ? `Prepared ${spells.map((id) => nameOf('spells', id)).join(', ')}.` : 'Prepared no spells.'
  if (!spendOn(context, { kind: 'spend', downtimeId: context.info.id, text }, text)) return false
  changeCharacter(context.character.id, (character) => {
    character.known = knownSpells(character)
    character.spells = [...spells]
  })
  return true
}

// ---------- Done once ----------
// Results from others are put on the character once, also after a reload: their ids are kept in this browser.

const DONE_KEY = 'growth.downtime.done'

function readDone(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') as unknown
    return Array.isArray(list) ? list.map(String) : []
  } catch {
    return []
  }
}

// Older saves have what was studied by name ("study/item:Old locket/<character>"): it would count again with an id.
const doneBefore = readDone()
const doneWithIds = doneBefore.map((key) =>
  key.replace(/^study\/(.+)\/([^/]+)$/, (_all, thing: string, id: string) => `study/${toStudyKey(thing)}/${id}`),
)
if (doneWithIds.some((key, n) => key !== doneBefore[n])) localStorage.setItem(DONE_KEY, JSON.stringify(doneWithIds))

function isDone(key: string): boolean {
  return readDone().includes(key)
}

function markDone(key: string) {
  localStorage.setItem(DONE_KEY, JSON.stringify([...readDone(), key].slice(-500)))
}

