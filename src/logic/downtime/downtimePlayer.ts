import { reactive, ref, watch } from 'vue'
import { findSpell } from '@/data/spells'
import { addExperience, computeSheet, copyCharacter, knownSpellNames, newId } from '@/logic/character/character'
import {
  applyHealing,
  applyTreatment,
  bestSkill,
  cantLearn,
  cantTrain,
  describeEnergy,
  healAmount,
  rollEnergy,
  trainingExperience,
  tutoredExperience,
  tutorGap,
  valueOf,
  type DowntimeAct,
  type DowntimeInfo,
  type PlaceView,
  type StudyView,
  type TutorRequest,
} from './downtime'
import { joined, sendDowntimeAct } from '@/logic/lobby/lobby'
import { useCondition } from '@/logic/character/playState'
import { useCharacters } from '@/logic/character/storage'
import { describeCheck, rollCheck } from '@/logic/character/wounds'
import type { Character, CharacterSheet } from '@/types'

// Downtime, as a player: the actions, rolled on this device with the character brought to the lobby. Each one costs
// a time unit, which the GM's browser takes. What an action changes about the character (experience, spells, health
// and wounds) is saved here; the rest (exploring, who studied what) the GM's browser keeps.
// Results from others come in here too: a tutor's roll, healing given. They're put on the character once.

const { find: findCharacter, save: saveCharacter } = useCharacters()

/** What this player's actions did, newest first: shown on the downtime screen. */
export const results = reactive<{ id: string; text: string }[]>([])

/** An act was sent and the GM's browser hasn't answered yet: wait before the next. */
export const waiting = ref(false)

function note(text: string) {
  results.unshift({ id: newId(), text })
  if (results.length > 40) results.length = 40
}

// The downtime changed: the GM's browser answered.
watch(
  () => joined.value?.downtime,
  () => (waiting.value = false),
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

/** Sends an act that costs a time unit, and notes what it did. False: no time left, or not connected. */
function spendOn(context: Context, act: DowntimeAct, text: string): boolean {
  if (context.info.left < 1 || waiting.value) return false
  if (!sendDowntimeAct(act)) return false
  waiting.value = true
  note(text)
  return true
}

/** Changes the character brought and saves it: the GM sees it too. */
function changeCharacter(id: string, apply: (character: Character) => void) {
  const saved = findCharacter(id)
  if (!saved) return
  const copy = copyCharacter(saved)
  apply(copy)
  saveCharacter(copy)
}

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

export function explore(place: PlaceView): boolean {
  const context = downtimeContext()
  if (!context || place.done) return false
  const roll = rollEnergy(context.character.dice)
  const skill = bestSkill(place.skills, context.sheet)
  const points = roll.total + (skill?.level ?? 0)
  const text =
    `Explored ${place.name}: rolled ${describeEnergy(roll)}` +
    (skill ? `, + ${skill.name} ${skill.level} = ${points} progress.` : ' progress.')
  return spendOn(context, { kind: 'explore', downtimeId: context.info.id, placeId: place.id, points, text }, text)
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
          character.studiedWeapons = [...new Set([...(character.studiedWeapons ?? []), thing.name])]
        })
        if (thing.unlocked.length) note(`${thing.name}: you can use ${thing.unlocked.join(', ')} now.`)
      }
    }
  },
)

// ---------- Training and tutoring ----------

export function train(proficiency: string, stat: string): boolean {
  const context = downtimeContext()
  if (!context || cantTrain(proficiency, context.sheet)) return false
  const roll = rollEnergy(context.character.dice)
  const check = rollCheck(valueOf(context.sheet, stat))
  const experience = trainingExperience(roll, check)
  const text =
    `Trained ${proficiency}: rolled ${describeEnergy(roll)}, ${describeCheck(check, stat)}: ` +
    `+${experience} experience.`
  if (!spendOn(context, { kind: 'spend', downtimeId: context.info.id, text }, text)) return false
  const levels = giveExperience(context.character.id, proficiency, experience)
  if (levels) note(levels.trim())
  return true
}

/** Party members who can tutor the character in a proficiency: enough levels better. */
export function possibleTutors(proficiency: string): { id: string; name: string; level: number }[] {
  const context = downtimeContext()
  if (!context) return []
  const needed = (context.sheet.proficiencies[proficiency] ?? 0) + tutorGap(context.character)
  return context.info.party
    .filter((member) => (member.proficiencies[proficiency] ?? 0) >= needed)
    .map((member) => ({ id: member.id, name: member.name, level: member.proficiencies[proficiency] ?? 0 }))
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

/** Heals the character or someone else: with Medicine, or by resting (only yourself). */
export function heal(targetId: string | null, how: 'medicine' | 'rest'): boolean {
  const context = downtimeContext()
  if (!context) return false
  const { character, sheet, info } = context
  if (how === 'medicine' && (sheet.proficiencies.Medicine ?? 0) === 0) return false
  const mine = useCondition(character.id, sheet.health)
  const roll = rollEnergy(character.dice)
  const check = how === 'medicine' ? rollCheck(sheet.proficiencies.Medicine ?? 0, mine.kit) : null
  const amount = healAmount(roll, how, check)
  const target = targetId ? info.party.find((member) => member.id === targetId) : undefined
  const label = how === 'rest' ? 'Rested' : `Healed ${target ? target.name : 'themselves'}`
  const checkText = check ? `, ${describeCheck(check, 'Medicine')}` : ''
  if (target) {
    const text = `${label}: rolled ${describeEnergy(roll)}${checkText}: ${amount} health.`
    return spendOn(context, { kind: 'care', downtimeId: info.id, targetId: target.id, care: 'heal', amount, text }, text)
  }
  const condition = { ...mine, severe: [...mine.severe] }
  const outcome = applyHealing(condition, amount, sheet.health, sheet.stats.Constitution)
  const text = `${label}: rolled ${describeEnergy(roll)}${checkText}: ${amount} health, ${outcome}.`
  if (!spendOn(context, { kind: 'spend', downtimeId: info.id, text }, text)) return false
  Object.assign(mine, condition)
  return true
}

/** Treats severe wounds for good: a Medicine check, then the energy roll is how much severity. */
export function treat(targetId: string | null): boolean {
  const context = downtimeContext()
  if (!context) return false
  const { character, sheet, info } = context
  if ((sheet.proficiencies.Medicine ?? 0) === 0) return false
  const mine = useCondition(character.id, sheet.health)
  const check = rollCheck(sheet.proficiencies.Medicine ?? 0, mine.kit)
  const roll = check.passed ? rollEnergy(character.dice) : null
  const amount = roll?.total ?? 0
  const target = targetId ? info.party.find((member) => member.id === targetId) : undefined
  const who = target ? `${target.name}'s` : 'their own'
  const rolled = roll ? `, rolled ${describeEnergy(roll)}` : ''
  if (target) {
    const text = `Treated ${who} wounds: ${describeCheck(check, 'Medicine')}${rolled}: ${amount ? `${amount} severity` : 'nothing treated'}.`
    return spendOn(context, { kind: 'care', downtimeId: info.id, targetId: target.id, care: 'treat', amount, text }, text)
  }
  const condition = { ...mine, severe: mine.severe.map((wound) => ({ ...wound })) }
  const outcome = amount ? applyTreatment(condition, amount) : 'nothing treated'
  const text = `Treated ${who} wounds: ${describeCheck(check, 'Medicine')}${rolled}: ${outcome}.`
  if (!spendOn(context, { kind: 'spend', downtimeId: info.id, text }, text)) return false
  Object.assign(mine, condition)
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

/** Spells the character could learn now, and where from: things they studied, and party members who know them. */
export function learnableSpells(): { name: string; from: string[]; progress: number; learnTime: number; cant: string | null }[] {
  const context = downtimeContext()
  if (!context) return []
  const sources = new Map<string, string[]>()
  const addSource = (spell: string, from: string) => sources.set(spell, [...(sources.get(spell) ?? []), from])
  for (const thing of context.info.studies) if (thing.studied) for (const spell of thing.spells) addSource(spell, thing.name)
  for (const member of context.info.party) for (const spell of member.known) addSource(spell, member.name)
  const known = new Set(knownSpellNames(context.character))
  // Started before, from a source that isn't here now: shown, but can't go on.
  for (const name of Object.keys(context.character.learning ?? {})) if (!sources.has(name)) sources.set(name, [])
  return [...sources]
    .filter(([name]) => !known.has(name))
    .map(([name, from]) => ({
      name,
      from,
      progress: context.character.learning?.[name] ?? 0,
      learnTime: findSpell(name)?.learnTime ?? 0,
      cant: from.length ? cantLearn(name, context.sheet) : 'Nobody here to learn it from.',
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function learn(name: string): boolean {
  const context = downtimeContext()
  const spell = findSpell(name)
  if (!context || !spell || cantLearn(name, context.sheet)) return false
  const progress = (context.character.learning?.[name] ?? 0) + 1
  const learned = progress >= spell.learnTime
  const text = learned
    ? `Learned ${name}! They know it now, and can prepare it.`
    : `Learning ${name}: ${progress} of ${spell.learnTime} time units.`
  if (!spendOn(context, { kind: 'spend', downtimeId: context.info.id, text }, text)) return false
  changeCharacter(context.character.id, (character) => {
    const learning = { ...(character.learning ?? {}) }
    if (learned) {
      delete learning[name]
      character.known = [...new Set([...(character.known ?? []), name])]
    } else {
      learning[name] = progress
    }
    character.learning = learning
  })
  return true
}

/** Changes the whole set of prepared spells, for one time unit. */
export function prepare(names: string[]): boolean {
  const context = downtimeContext()
  if (!context || names.length > context.sheet.spellSlots) return false
  const text = names.length ? `Prepared ${names.join(', ')}.` : 'Prepared no spells.'
  if (!spendOn(context, { kind: 'spend', downtimeId: context.info.id, text }, text)) return false
  changeCharacter(context.character.id, (character) => {
    character.known = knownSpellNames(character)
    character.spells = [...names]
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

function isDone(key: string): boolean {
  return readDone().includes(key)
}

function markDone(key: string) {
  localStorage.setItem(DONE_KEY, JSON.stringify([...readDone(), key].slice(-500)))
}

