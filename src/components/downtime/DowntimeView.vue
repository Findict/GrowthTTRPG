<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { experienceForNextLevel, MAX_PROFICIENCY } from '@/data/rules'
import { PROFICIENCY_GROUPS } from '@/data/proficiencies'
import { findSpell, missingNeeds } from '@/data/spells'
import { computeSheet, knownSpellNames } from '@/logic/character/character'
import { cantTrain, trainingStats, tutorGap, valueOf, type TutorRequest } from '@/logic/downtime/downtime'
import {
  answerTutor,
  askTutor,
  cancelAsk,
  explore,
  heal,
  learn,
  learnableSpells,
  possibleTutors,
  prepare,
  results,
  study,
  studentLeft,
  train,
  treat,
  waiting,
} from '@/logic/downtime/downtimePlayer'
import { joined } from '@/logic/lobby/lobby'
import { useCondition } from '@/logic/character/playState'
import { useCharacters } from '@/logic/character/storage'
import { describeClock } from '@/logic/shared/time'
import type { Condition } from '@/logic/character/wounds'

// Downtime, for a player in a lobby: the time units left for the character they brought, and what to spend them on.
// Every action costs one time unit. The GM started the downtime, and sees what everyone does.

const emit = defineEmits<{ back: []; pick: [] }>()

const { find } = useCharacters()

const info = computed(() => joined.value?.downtime ?? null)
const character = computed(() => (joined.value?.characterId ? find(joined.value.characterId) : undefined))
const sheet = computed(() => (character.value ? computeSheet(character.value) : null))
/** Their health and wounds (from the Play tab), which healing changes. */
const condition = shallowRef<Condition | null>(null)
watch(
  () => [character.value?.id, sheet.value?.health] as const,
  ([id, health]) => (condition.value = id && health !== undefined ? useCondition(id, health) : null),
  { immediate: true },
)
/** The character brought is the one the downtime is about (the GM's answer for a new one may still be coming). */
const ready = computed(() => !!info.value && !!character.value && info.value.characterId === character.value.id)
const left = computed(() => (ready.value ? (info.value?.left ?? 0) : 0))
const canAct = computed(() => ready.value && left.value > 0 && !waiting.value)

type Tab = 'explore' | 'train' | 'heal' | 'spells' | 'log'
const TABS: { id: Tab; label: string }[] = [
  { id: 'explore', label: 'Explore & study' },
  { id: 'train', label: 'Train & tutoring' },
  { id: 'heal', label: 'Heal' },
  { id: 'spells', label: 'Spells' },
  { id: 'log', label: 'What happened' },
]
const tab = ref<Tab>('explore')

// ---------- Tutoring asked of them, and asked by them ----------

const asks = computed(() =>
  (info.value?.tutoring ?? []).filter((r) => r.state === 'asked' && r.tutorId === character.value?.id),
)
const myAsks = computed(() =>
  (info.value?.tutoring ?? []).filter((r) => r.state !== 'done' && r.studentId === character.value?.id),
)
function describeAsk(request: TutorRequest): string {
  if (request.state === 'asked') return `Waiting for ${request.tutorName} to tutor you in ${request.proficiency}.`
  if (request.state === 'declined') return `${request.tutorName} can't tutor you in ${request.proficiency} now.`
  return `${request.tutorName} is tutoring you in ${request.proficiency}…`
}

// ---------- Training ----------

const trainable = computed(() =>
  PROFICIENCY_GROUPS.map((group) => ({
    name: group.name,
    proficiencies: group.proficiencies
      .map((p) => p.name)
      .filter((name) => sheet.value && (sheet.value.proficiencies[name] ?? 0) > 0),
  })).filter((group) => group.proficiencies.length > 0),
)
const toTrain = ref('')
const trainStat = ref('')
watch(toTrain, (name) => (trainStat.value = trainingStats(name)[0] ?? ''))
const trainProblem = computed(() => (toTrain.value && sheet.value ? cantTrain(toTrain.value, sheet.value) : null))
const WEAPON_PROFICIENCIES = PROFICIENCY_GROUPS.find((g) => g.name === 'Weapons')?.proficiencies.map((p) => p.name) ?? []
const needsWeapon = computed(() => WEAPON_PROFICIENCIES.includes(toTrain.value))

function experienceText(name: string): string {
  if (!sheet.value || !name) return ''
  const level = sheet.value.proficiencies[name] ?? 0
  if (level >= MAX_PROFICIENCY) return `${name} ${level}: the maximum.`
  return `${name} ${level}: ${sheet.value.experience[name] ?? 0} of ${experienceForNextLevel(level)} experience to ${level + 1}.`
}

// ---------- Being tutored ----------

const toLearn = ref('')
const tutorId = ref('')
const tutorStat = ref('')
const tutors = computed(() => (toLearn.value ? possibleTutors(toLearn.value) : []))
watch(toLearn, (name) => {
  tutorStat.value = trainingStats(name)[0] ?? ''
  tutorId.value = ''
})
watch(tutors, (list) => {
  if (!list.some((t) => t.id === tutorId.value)) tutorId.value = list[0]?.id ?? ''
})

function ask() {
  if (askTutor(tutorId.value, toLearn.value, tutorStat.value)) toLearn.value = ''
}

// ---------- Healing ----------

const healTarget = ref('')
const treatTarget = ref('')
const medicine = computed(() => sheet.value?.proficiencies.Medicine ?? 0)
const kit = computed(() => condition.value?.kit ?? 0)

// ---------- Spells ----------

const learnable = computed(() => (ready.value && character.value ? learnableSpells() : []))
const knownNames = computed(() => (character.value ? knownSpellNames(character.value) : []))
const prepared = ref<string[]>([])
watch(
  () => character.value?.spells,
  (spells) => (prepared.value = [...(spells ?? [])]),
  { immediate: true },
)
const preparedChanged = computed(
  () => JSON.stringify([...prepared.value].sort()) !== JSON.stringify([...(character.value?.spells ?? [])].sort()),
)
function togglePrepared(name: string) {
  prepared.value = prepared.value.includes(name) ? prepared.value.filter((n) => n !== name) : [...prepared.value, name]
}
function missingFor(name: string): string {
  const spell = findSpell(name)
  if (!spell || !sheet.value) return 'not in this campaign'
  const missing = missingNeeds(spell, sheet.value)
  return missing.length ? `needs ${missing.join(', ')}` : ''
}
const preparedProblem = computed(() => {
  if (!sheet.value) return ''
  if (prepared.value.length > sheet.value.spellSlots) return `You can prepare ${sheet.value.spellSlots}.`
  const cant = prepared.value.filter((name) => missingFor(name))
  return cant.length ? `You can't prepare ${cant.join(', ')}: you don't have what it needs.` : ''
})

const log = computed(() => [...(info.value?.log ?? [])].reverse())
</script>

<template>
  <section class="stack downtime-view">
    <div class="row between wrap">
      <button type="button" @click="emit('back')">← Back</button>
      <span v-if="waiting" class="muted small">Waiting for the GM…</span>
    </div>

    <p v-if="!info" class="muted">There's no downtime going on. The GM starts one from the lobby.</p>
    <template v-else>
      <div class="panel stack">
        <div class="panel-head">
          <h1>{{ info.name || 'Downtime' }}</h1>
          <span v-if="ready" class="downtime-units">
            <strong>{{ left }}</strong> of {{ info.units }} time units left
          </span>
        </div>
        <HelpButton title="Downtime">
          <p>
            You're safe, and have time to yourselves: one time unit per 15 minutes. Every action costs one time unit.
            Your dice are rolled here, and the GM sees what everyone did.
          </p>
          <p>
            Exploring is for the whole party: what anyone finds can go to anyone. Training and being tutored give
            experience, and enough experience raises a proficiency. Learning a spell takes its own number of time
            units, which are kept until you've learned it.
          </p>
        </HelpButton>
        <p v-if="!character" class="small">
          Bring a character to take part.
          <button type="button" class="small" @click="emit('pick')">Pick a character</button>
        </p>
        <p v-else-if="!ready" class="muted small">Getting the downtime for {{ character.name }}…</p>
        <p v-else-if="left === 0" class="small">{{ character.name }} has no time left. The GM can give more.</p>
        <p v-else class="muted small">For {{ character.name || 'your character' }}.</p>
      </div>

      <!-- Tutoring asked of them -->
      <div v-for="request in asks" :key="request.id" class="panel stack downtime-ask" role="alert">
        <p>
          <strong>{{ request.studentName }}</strong> asks you to tutor them in <strong>{{ request.proficiency }}</strong>.
          It costs you each a time unit.
          <template v-if="studentLeft(request) < 1"> They have no time left.</template>
        </p>
        <div class="row wrap">
          <button type="button" class="primary" :disabled="!canAct || studentLeft(request) < 1" @click="answerTutor(request, true)">
            Tutor them (1 time unit)
          </button>
          <button type="button" @click="answerTutor(request, false)">Not now</button>
        </div>
      </div>
      <div v-for="request in myAsks" :key="request.id" class="draft-note small row between wrap">
        <span>{{ describeAsk(request) }}</span>
        <button v-if="request.state === 'asked'" type="button" class="small" @click="cancelAsk(request)">Cancel</button>
      </div>

      <template v-if="ready && sheet && character">
        <nav class="tabs" role="tablist" aria-label="Downtime">
          <button
            v-for="t in TABS"
            :key="t.id"
            role="tab"
            :aria-selected="tab === t.id"
            :class="{ active: tab === t.id }"
            @click="tab = t.id"
          >
            {{ t.label }}
          </button>
        </nav>

        <!-- Exploring and studying -->
        <div v-if="tab === 'explore'" class="stack" role="tabpanel">
          <div class="panel stack">
            <h2>Explore</h2>
            <p class="muted small">
              Roll your energy dice, and add the best of the place's skills you have: that's progress for the whole party.
            </p>
            <p v-if="info.places.length === 0" class="muted">No places to explore in this downtime.</p>
            <div v-for="place in info.places" :key="place.id" class="downtime-card stack">
              <div class="row between wrap">
                <strong>{{ place.name }}</strong>
                <span class="muted small">{{ place.done ? 'Fully explored' : `${place.progress} points so far` }}</span>
              </div>
              <p v-if="place.description" class="small">{{ place.description }}</p>
              <p v-if="place.skills.length" class="small">
                Skills: {{ place.skills.map((s) => `${s} ${sheet?.proficiencies[s] ?? 0}`).join(', ') }}
              </p>
              <ul v-if="place.found.length" class="small found-items">
                <li v-for="item in place.found" :key="item.id">
                  <strong>{{ item.name }}</strong><template v-if="item.description">: {{ item.description }}</template>
                  <span v-if="item.link && info.studies.some((s) => s.key === item.link)" class="muted"> · can be studied</span>
                </li>
              </ul>
              <div class="row">
                <button type="button" :disabled="!canAct || place.done" @click="explore(place)">Explore (1 time unit)</button>
              </div>
            </div>
          </div>

          <div class="panel stack">
            <h2>Study</h2>
            <p v-if="info.studies.length === 0" class="muted">Nothing to study in this downtime.</p>
            <div v-for="thing in info.studies" :key="thing.key" class="downtime-card stack">
              <div class="row between wrap">
                <strong>{{ thing.name }}</strong>
                <span class="muted small">
                  {{ thing.check }} check ({{ valueOf(sheet, thing.check) }})<template v-if="thing.easier > 0">, {{ thing.easier }} easier</template><template v-else-if="thing.easier < 0">, {{ -thing.easier }} harder</template>
                </span>
              </div>
              <p v-if="thing.description" class="small">{{ thing.description }}</p>
              <template v-if="thing.studied">
                <p v-if="thing.reward" class="personality small">{{ thing.reward }}</p>
                <p v-if="thing.unlocked.length" class="small">
                  Unlocked on the card: <strong>{{ thing.unlocked.join(', ') }}</strong>.
                </p>
                <p v-if="thing.spells.length" class="small">You can learn {{ thing.spells.join(', ') }} from it: see Spells.</p>
              </template>
              <p v-else-if="thing.kind === 'weapon'" class="small more-to-learn">It looks like there is more to learn…</p>
              <div class="row">
                <button type="button" :disabled="!canAct || thing.studied" @click="study(thing)">
                  {{ thing.studied ? 'Studied' : 'Study (1 time unit)' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Training and being tutored -->
        <div v-else-if="tab === 'train'" class="stack" role="tabpanel">
          <div class="panel stack">
            <h2>Train</h2>
            <p class="muted small">
              Roll your energy dice, and make a check on one of the proficiency's stats: pass, and you get the roll
              three times over in experience; fail, and once.
            </p>
            <div class="row wrap">
              <label class="grow">
                Proficiency
                <select v-model="toTrain">
                  <option value="">Pick one…</option>
                  <optgroup v-for="group in trainable" :key="group.name" :label="group.name">
                    <option v-for="name in group.proficiencies" :key="name" :value="name">
                      {{ name }} {{ sheet.proficiencies[name] }}
                    </option>
                  </optgroup>
                </select>
              </label>
              <label v-if="toTrain">
                Check on
                <select v-model="trainStat">
                  <option v-for="stat in trainingStats(toTrain)" :key="stat" :value="stat">
                    {{ stat }} {{ valueOf(sheet, stat) }}
                  </option>
                </select>
              </label>
            </div>
            <p v-if="toTrain" class="muted small">{{ experienceText(toTrain) }}</p>
            <p v-if="trainProblem" class="small error">{{ trainProblem }}</p>
            <p v-else-if="needsWeapon" class="muted small">You need a weapon for it at hand.</p>
            <div class="row">
              <button type="button" :disabled="!canAct || !toTrain || !trainStat || !!trainProblem" @click="train(toTrain, trainStat)">
                Train (1 time unit)
              </button>
            </div>
          </div>

          <div class="panel stack">
            <h2>Be tutored</h2>
            <p class="muted small">
              Ask someone in the party who's at least {{ tutorGap(character) }} levels better than you in it.
              You roll as for training, and their roll counts three times over too. It costs you each a time unit.
              It's also how you learn a proficiency you don't have yet.
            </p>
            <div class="row wrap">
              <label class="grow">
                Proficiency
                <select v-model="toLearn">
                  <option value="">Pick one…</option>
                  <optgroup v-for="group in PROFICIENCY_GROUPS" :key="group.name" :label="group.name">
                    <option v-for="p in group.proficiencies" :key="p.name" :value="p.name">
                      {{ p.name }} {{ sheet.proficiencies[p.name] }}
                    </option>
                  </optgroup>
                </select>
              </label>
              <label v-if="toLearn">
                Tutor
                <select v-model="tutorId" :disabled="tutors.length === 0">
                  <option v-if="tutors.length === 0" value="">Nobody here is good enough</option>
                  <option v-for="t in tutors" :key="t.id" :value="t.id">{{ t.name }} ({{ toLearn }} {{ t.level }})</option>
                </select>
              </label>
              <label v-if="toLearn">
                Check on
                <select v-model="tutorStat">
                  <option v-for="stat in trainingStats(toLearn)" :key="stat" :value="stat">
                    {{ stat }} {{ valueOf(sheet, stat) }}
                  </option>
                </select>
              </label>
            </div>
            <p v-if="toLearn" class="muted small">{{ experienceText(toLearn) }}</p>
            <div class="row">
              <button type="button" :disabled="!canAct || !toLearn || !tutorId" @click="ask">Ask them</button>
            </div>
          </div>
          <p class="muted small">
            Which stats go with each proficiency, and how much experience a level takes, aren't decided yet: these are
            placeholders.
          </p>
        </div>

        <!-- Healing and treating wounds -->
        <div v-else-if="tab === 'heal'" class="stack" role="tabpanel">
          <div class="panel stack">
            <div class="panel-head">
              <h2>Heal</h2>
              <span v-if="condition" class="muted small">
                You: {{ condition.dead ? 'dead' : condition.down ? `down, wound ${condition.wound}` : `health ${condition.health} of ${sheet.health}` }}
              </span>
            </div>
            <p class="muted small">
              Roll your energy dice. With Medicine: pass the check, and heal that much; fail, and heal 1. Resting heals
              yourself a quarter of it, rounded up.<template v-if="kit"> Your medical kit makes the check {{ kit }} easier.</template>
            </p>
            <div class="row wrap">
              <label class="grow">
                Who
                <select v-model="healTarget">
                  <option value="">Yourself</option>
                  <option v-for="member in info.party" :key="member.id" :value="member.id">{{ member.name }}</option>
                </select>
              </label>
            </div>
            <div class="row wrap">
              <button type="button" :disabled="!canAct || medicine === 0" @click="heal(healTarget || null, 'medicine')">
                With Medicine {{ medicine }} (1 time unit)
              </button>
              <button type="button" :disabled="!canAct || !!healTarget" @click="heal(null, 'rest')">Rest (1 time unit)</button>
            </div>
            <p v-if="medicine === 0" class="muted small">With Medicine 0 you can only rest.</p>
          </div>

          <div class="panel stack">
            <div class="panel-head">
              <h2>Treat severe wounds</h2>
              <span v-if="condition" class="muted small">
                Yours: {{ condition.severe.length ? condition.severe.map((w) => w.severity).join(', ') : 'none' }}
              </span>
            </div>
            <p class="muted small">
              Pass a Medicine check, and roll your energy dice: that much severity is treated for good, the smallest
              wounds first.
            </p>
            <div class="row wrap">
              <label class="grow">
                Whose
                <select v-model="treatTarget">
                  <option value="">Your own</option>
                  <option v-for="member in info.party" :key="member.id" :value="member.id">{{ member.name }}'s</option>
                </select>
              </label>
            </div>
            <div class="row">
              <button type="button" :disabled="!canAct || medicine === 0" @click="treat(treatTarget || null)">
                Treat (1 time unit)
              </button>
            </div>
            <p v-if="medicine === 0" class="muted small">With Medicine 0 you can't treat wounds.</p>
          </div>
        </div>

        <!-- Spells -->
        <div v-else-if="tab === 'spells'" class="stack" role="tabpanel">
          <div class="panel stack">
            <h2>Learn a spell</h2>
            <p class="muted small">
              From something you studied, or from someone in the party who knows it. Each spell takes its own number of
              time units; what you've done is kept, also from another source.
            </p>
            <p v-if="learnable.length === 0" class="muted">Nothing to learn here right now.</p>
            <div v-for="spell in learnable" :key="spell.name" class="downtime-card stack">
              <div class="row between wrap">
                <strong>{{ spell.name }}</strong>
                <span class="muted small">{{ spell.progress }} of {{ spell.learnTime }} time units</span>
              </div>
              <progress :value="spell.progress" :max="spell.learnTime" class="downtime-progress" />
              <p class="small">
                <template v-if="spell.from.length">From {{ spell.from.join(', ') }}.</template>
                <span v-if="spell.cant" class="error"> {{ spell.cant }}</span>
              </p>
              <div class="row">
                <button type="button" :disabled="!canAct || !!spell.cant" @click="learn(spell.name)">Learn (1 time unit)</button>
              </div>
            </div>
          </div>

          <div class="panel stack">
            <div class="panel-head">
              <h2>Prepared spells</h2>
              <span class="muted small">{{ prepared.length }} of {{ sheet.spellSlots }}</span>
            </div>
            <p class="muted small">
              The spells you know, and which of them you've prepared: those you can cast. Change the whole set at once,
              for one time unit.
            </p>
            <p v-if="knownNames.length === 0" class="muted">You don't know any spells yet.</p>
            <label v-for="name in knownNames" :key="name" class="inline">
              <input type="checkbox" :checked="prepared.includes(name)" @change="togglePrepared(name)" />
              {{ name }}
              <span v-if="missingFor(name)" class="muted small">({{ missingFor(name) }})</span>
            </label>
            <p v-if="preparedProblem" class="small error">{{ preparedProblem }}</p>
            <div class="row wrap">
              <button type="button" :disabled="!canAct || !preparedChanged || !!preparedProblem" @click="prepare(prepared)">
                Change prepared spells (1 time unit)
              </button>
              <button v-if="preparedChanged" type="button" @click="prepared = [...(character?.spells ?? [])]">Undo</button>
            </div>
          </div>
        </div>

        <!-- What happened -->
        <div v-else class="stack" role="tabpanel">
          <div class="panel stack">
            <h2>Your rolls</h2>
            <p v-if="results.length === 0" class="muted small">Nothing yet.</p>
            <ul class="downtime-log small">
              <li v-for="r in results" :key="r.id">{{ r.text }}</li>
            </ul>
          </div>
          <div class="panel stack">
            <h2>The party</h2>
            <p v-if="log.length === 0" class="muted small">Nothing yet.</p>
            <ul class="downtime-log small">
              <li v-for="entry in log" :key="entry.id">
                <span class="muted">{{ describeClock(entry.at) }}</span> <strong>{{ entry.characterName }}</strong>: {{ entry.text }}
              </li>
            </ul>
          </div>
        </div>

        <!-- The latest result, under every tab -->
        <p v-if="tab !== 'log' && results[0]" class="draft-note small downtime-latest" aria-live="polite">{{ results[0].text }}</p>
      </template>
    </template>
  </section>
</template>
