import { describe, expect, it } from 'vitest'
import { computeSheet } from '@/logic/character/character'
import { freshCondition } from '@/logic/character/wounds'
import { aCharacter, item, spell, trait } from '../../make'
import {
  applyAct,
  applyHealing,
  applyTreatment,
  cantLearn,
  downtimeInfo,
  emptyDowntime,
  healAmount,
  newPlace,
  partyMember,
  studyKey,
  trainingExperience,
  tutoredExperience,
  tutorGap,
  unitsLeft,
  type CampaignDowntime,
  type DowntimeAct,
} from '@/logic/downtime/downtime'

// Rules/World Systems/Down Time, and what the GM's browser does with what players send.

const rolled = (...values: number[]) => ({ dice: values.map(() => 6 as const), values, total: values.reduce((a, b) => a + b, 0) })
const check = (passed: boolean) => ({ roll: 1, easier: 0, against: 5, passed })

const locket = studyKey('item', item('Old locket'))

/** 4 time units, and the rules' forest hut: a bow at 13 points, a locket to study at 17. */
function hut() {
  const ada = aCharacter({ name: 'Ada' })
  const bram = aCharacter({ name: 'Bram' })
  const found = { description: '' }
  const downtime: CampaignDowntime = {
    ...emptyDowntime(),
    places: [
      {
        ...newPlace('hut'),
        name: 'Hut',
        secret: 'A ghost lives here',
        items: [
          { ...found, id: 'bow', name: 'Short bow', points: 13, link: null },
          { ...found, id: 'locket', name: 'Old locket', points: 17, link: locket },
        ],
      },
    ],
    running: {
      id: 'now', name: '', units: 4, left: {}, places: ['hut'], studies: [], log: [], tutoring: [], care: [], startedAt: '',
    },
  }
  const running = downtime.running!
  const party = [ada, bram].map((one) => partyMember(running, one, computeSheet(one)))
  let ids = 0
  type Act = DowntimeAct extends infer A ? (A extends DowntimeAct ? Omit<A, 'downtimeId'> : never) : never
  const act = (who: typeof ada, what: Act) =>
    applyAct(downtime, who, { ...what, downtimeId: 'now' } as DowntimeAct, party, () => `id-${++ids}`)
  return { ada, bram, downtime, running, party, act, place: downtime.places[0], see: (who: typeof ada) => downtimeInfo(downtime, who.id, party)! }
}

describe('training', () => {
  it('counts the energy roll three times when the check passes, and once when not', () => {
    expect(trainingExperience(rolled(3, 4), check(true))).toBe(21)
    expect(trainingExperience(rolled(3, 4), check(false))).toBe(7)
  })

  it("adds a tutor's dice three times either way", () => {
    expect(tutoredExperience(rolled(3, 4), check(true), [2, 2])).toBe(33)
    expect(tutoredExperience(rolled(3, 4), check(false), [2, 2])).toBe(19)
  })

  it('takes a tutor 3 levels better, or fewer with the right trait', () => {
    expect(tutorGap(aCharacter())).toBe(3)
    expect(tutorGap(aCharacter({ traits: [trait('Good Student')] }))).toBe(2)
    expect(tutorGap(aCharacter({ traits: [trait('Good Student'), trait('Gifted Talent')] }))).toBe(1)
  })
})

describe('healing', () => {
  it('is the full roll with Medicine, 1 when that fails, and a quarter rounded up when resting', () => {
    expect(healAmount(rolled(5, 4), 'medicine', check(true))).toBe(9)
    expect(healAmount(rolled(5, 4), 'medicine', check(false))).toBe(1)
    expect(healAmount(rolled(5, 4), 'rest', null)).toBe(3)
  })

  it("doesn't go over the most, and heals a wound first", () => {
    const condition = { ...freshCondition(10) }
    applyHealing(condition, 9, 12, 3)
    expect(condition.health).toBe(12)
    const down = { ...freshCondition(0), down: true, out: true, wound: 6 }
    applyHealing(down, 4, 12, 3)
    expect(down).toMatchObject({ down: true, wound: 2, health: 0 })
    applyHealing(down, 4, 12, 3)
    expect(down).toMatchObject({ down: false, wound: 0, health: 3 })
  })

  it('treats as many severe wounds as it can, and lessens the next', () => {
    const condition = { ...freshCondition(5), severe: [{ id: 1, severity: 4 }, { id: 2, severity: 1 }, { id: 3, severity: 2 }] }
    applyTreatment(condition, 5)
    expect(condition.severe).toEqual([{ id: 1, severity: 2 }])
  })
})

describe('learning a spell', () => {
  it('takes what the spell needs, once', () => {
    const fireball = spell('Fireball')
    expect(cantLearn(fireball, computeSheet(aCharacter()))).toContain('Fire magic 4')
    expect(cantLearn(fireball, computeSheet(aCharacter({ known: [fireball] })))).toBe('You know it already.')
  })
})

describe('exploring', () => {
  it('stops when something is found, and only takes the time used', () => {
    const { ada, bram, act, place, running } = hut()
    expect(act(ada, { kind: 'explore', placeId: 'hut', rolls: [7, 6, 5], skill: null })).toBe(true)
    expect(place.progress).toBe(13)
    expect([unitsLeft(running, ada.id), unitsLeft(running, bram.id)]).toEqual([2, 4])
  })

  it('adds the skill to every roll', () => {
    const { ada, act, place } = hut()
    act(ada, { kind: 'explore', placeId: 'hut', rolls: [2, 2], skill: { name: 'History', level: 3 } })
    expect(place.progress).toBe(10)
  })

  it('makes what was found something to study, and is over once all is found', () => {
    const { ada, bram, act, running } = hut()
    act(ada, { kind: 'explore', placeId: 'hut', rolls: [20], skill: null })
    expect(running.studies).toEqual([locket])
    expect(act(bram, { kind: 'explore', placeId: 'hut', rolls: [5], skill: null })).toBe(false)
    expect(unitsLeft(running, bram.id)).toBe(4)
  })

  it('gives a thing found to one of them only, and not before it is found', () => {
    const { ada, bram, act } = hut()
    expect(act(ada, { kind: 'take', placeId: 'hut', itemId: 'bow' })).toBe(false)
    act(ada, { kind: 'explore', placeId: 'hut', rolls: [13], skill: null })
    expect(act(bram, { kind: 'take', placeId: 'hut', itemId: 'bow' })).toBe(true)
    expect(act(ada, { kind: 'take', placeId: 'hut', itemId: 'bow' })).toBe(false)
  })
})

describe('time units', () => {
  it("can't be spent when they're gone, and nothing changes then", () => {
    const { ada, act, running, place } = hut()
    expect(act(ada, { kind: 'spend', text: 'Slept', units: 5 })).toBe(false)
    expect(act(ada, { kind: 'spend', text: 'Slept', units: 4 })).toBe(true)
    expect(act(ada, { kind: 'explore', placeId: 'hut', rolls: [9], skill: null })).toBe(false)
    expect([unitsLeft(running, ada.id), place.progress]).toEqual([0, 0])
  })

  it('are never given by a player sending less than none', () => {
    const { ada, act, running } = hut()
    act(ada, { kind: 'spend', text: 'Cheated', units: -3 })
    expect(unitsLeft(running, ada.id)).toBe(3)
  })

  it('go from both when a tutor accepts, not when they are asked', () => {
    const { ada, bram, act, running } = hut()
    act(ada, { kind: 'tutor-ask', tutorId: bram.id, proficiency: 'Swords', stat: 'Strength' })
    const requestId = running.tutoring[0].id
    expect(unitsLeft(running, ada.id)).toBe(4)
    // Only the tutor can say yes, and once.
    expect(act(ada, { kind: 'tutor-answer', requestId, accepted: true, roll: [4] })).toBe(false)
    expect(act(bram, { kind: 'tutor-answer', requestId, accepted: true, roll: [4] })).toBe(true)
    expect(act(bram, { kind: 'tutor-answer', requestId, accepted: true, roll: [4] })).toBe(false)
    expect([unitsLeft(running, ada.id), unitsLeft(running, bram.id)]).toEqual([3, 3])
  })
})

describe('what players see', () => {
  it("isn't the GM's secrets, or what's still to be found", () => {
    const { ada, act, see } = hut()
    act(ada, { kind: 'explore', placeId: 'hut', rolls: [13], skill: null })
    const text = JSON.stringify(see(ada))
    expect(text).toContain('Short bow')
    expect(text).not.toContain('Old locket')
    expect(text).not.toContain('ghost')
  })

  it('of something to study is only what it gives once they studied it, never its secret', () => {
    const { ada, bram, act, running, see } = hut()
    running.studies = [locket]
    expect(see(ada).studies[0]).toMatchObject({ studied: false, reward: '' })
    act(ada, { kind: 'study', studyKey: locket, passed: true, text: '' })
    expect(see(ada).studies[0].reward).toContain('a name scratched into the metal')
    expect(see(bram).studies[0].reward).toBe('')
    expect(JSON.stringify(see(ada))).not.toContain('Who it belonged to')
  })
})
