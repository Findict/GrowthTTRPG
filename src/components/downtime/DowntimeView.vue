<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import HowLong from './HowLong.vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { experienceForNextLevel, MAX_PROFICIENCY } from '@/data/rules'
import { PROFICIENCY_GROUPS } from '@/data/proficiencies'
import { findSpell, missingNeeds } from '@/data/spells'
import { computeSheet, knownSpells } from '@/logic/character/character'
import KitPicker from '@/components/character/KitPicker.vue'
import { describeThing, isTooHeavy, kitsOf } from '@/logic/character/inventory'
import { cantTrain, thingOf, trainingStats, tutorGap, valueOf, type PlaceItem, type TutorRequest } from '@/logic/downtime/downtime'
import {
  answerTutor,
  askTutor,
  cancelAsk,
  explore,
  heal,
  isHealed,
  learn,
  learnableSpells,
  possibleTutors,
  prepare,
  results,
  study,
  studentLeft,
  take,
  train,
  treat,
  waiting,
} from '@/logic/downtime/downtimePlayer'
import { nameOf } from '@/logic/homebrew/homebrew'
import { joined } from '@/logic/lobby/joinState'
import { useCondition } from '@/logic/character/playState'
import { useCharacters } from '@/logic/character/storage'
import { describeClock } from '@/logic/shared/time'
import type { Condition } from '@/logic/character/wounds'
import type { EntryId } from '@/types'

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
watch(toTrain, (name) => (trainStat.value = bestStat(name)))
/** The stat to check on that they're best at. */
function bestStat(proficiency: string): string {
  const s = sheet.value
  const stats = trainingStats(proficiency)
  return s ? stats.reduce((best, stat) => (valueOf(s, stat) > valueOf(s, best) ? stat : best), stats[0] ?? '') : ''
}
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
  tutorStat.value = bestStat(name)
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

/** The medical kit for the checks to heal, and the ones to treat: none until you pick one, as every check uses one up. */
const kits = computed(() => (character.value ? kitsOf(character.value) : []))
const healKit = ref<EntryId<'items'> | null>(null)
const treatKit = ref<EntryId<'items'> | null>(null)
watch(kits, (list) => {
  const left = (id: EntryId<'items'> | null) => (list.some(({ kit }) => kit.id === id) ? id : null)
  healKit.value = left(healKit.value)
  treatKit.value = left(treatKit.value)
})

/** Something found is too heavy to carry with everything else they have. */
const tooHeavy = (item: PlaceItem) =>
  sheet.value !== null && isTooHeavy(describeThing(thingOf(item)).weight, sheet.value.maxWeight - sheet.value.weight)
/** Yourself, with nothing left to heal. */
const healed = computed(() => !healTarget.value && !!condition.value && !!sheet.value && isHealed(condition.value, sheet.value.health))
const treated = computed(() => !treatTarget.value && condition.value?.severe.length === 0)

// ---------- Spells ----------

const learnable = computed(() => (ready.value && character.value ? learnableSpells() : []))
const known = computed(() => (character.value ? knownSpells(character.value) : []))
const prepared = ref<EntryId<'spells'>[]>([])
watch(
  () => character.value?.spells,
  (spells) => (prepared.value = [...(spells ?? [])]),
  { immediate: true },
)
const preparedChanged = computed(
  () => JSON.stringify([...prepared.value].sort()) !== JSON.stringify([...(character.value?.spells ?? [])].sort()),
)
function togglePrepared(id: EntryId<'spells'>) {
  prepared.value = prepared.value.includes(id) ? prepared.value.filter((n) => n !== id) : [...prepared.value, id]
}
function missingFor(id: EntryId<'spells'>): string {
  const spell = findSpell(id)
  if (!spell || !sheet.value) return 'not in this campaign'
  const missing = missingNeeds(spell, sheet.value)
  return missing.length ? `needs ${missing.join(', ')}` : ''
}
const preparedProblem = computed(() => {
  if (!sheet.value) return ''
  if (prepared.value.length > sheet.value.spellSlots) return `You can prepare ${sheet.value.spellSlots}.`
  const cant = prepared.value.filter((id) => missingFor(id)).map((id) => nameOf('spells', id))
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
            <!-- The GM can give more than it started with -->
            <strong>{{ left }}</strong><template v-if="left <= info.units"> of {{ info.units }}</template> time units left
          </span>
        </div>
        <HelpButton title="Downtime" wide>
          <p>
            You're safe, and have time to yourselves: one time unit per 15 minutes. Every action costs one time unit.
            Your dice are rolled here, and the GM sees what everyone did.
          </p>
          <p>
            Most actions can go on for longer: pick how many time units after you click one. It stops by itself when
            there's nothing left to do, e.g. you're at full health or found something, and you keep the time that's left.
          </p>
          <p>
            <strong>Explore:</strong> your roll, plus the best of the place's skills you have, is progress for the whole
            party. What anyone finds can go to anyone.
          </p>
          <p>
            <strong>Train:</strong> make a check on one of the proficiency's stats. Pass, and you get the roll three times
            over in experience; fail, and once. Enough experience raises the proficiency.
          </p>
          <p>
            <strong>Be tutored</strong> by someone in the party
            <template v-if="character">who's at least {{ tutorGap(character) }} levels better than you in it</template
            ><template v-else>who's better than you in it</template>. You roll as for training, and their roll counts three
            times over too. It costs you each a time unit. It's also how you learn a proficiency you don't have yet.
          </p>
          <p>
            <strong>Heal:</strong> pass a Medicine check, and heal what you roll; fail, and heal 1. Resting heals yourself
            a quarter of the roll, rounded up.
          </p>
          <p>
            <strong>Treat severe wounds:</strong> pass a Medicine check, and that much severity is treated for good, the
            smallest wounds first.
          </p>
          <p>
            <strong>Medical kits</strong> make a Medicine check easier. Each check uses one up, whether it passes or not. For
            several time units, that's one for each, while they last.
          </p>
          <p>
            <strong>Learn a spell</strong> from something you studied, or from someone in the party who knows it. Each takes
            its own number of time units, which are kept, also from another source.
          </p>
          <p><strong>Prepared spells</strong> are the ones you can cast. Change the whole set at once.</p>
        </HelpButton>
        <p v-if="!character" class="small">
          Bring a character to take part.
          <button type="button" class="small" @click="emit('pick')">Pick a character</button>
        </p>
        <p v-else-if="!ready" class="muted small">Getting the downtime for {{ character.name }}…</p>
        <p v-else-if="left === 0" class="small">{{ character.name }} has no time left. The GM can give more.</p>
      </div>

      <!-- Tutoring asked of them -->
      <div v-for="request in asks" :key="request.id" class="panel stack downtime-ask" role="alert">
        <p>
          <strong>{{ request.studentName }}</strong> asks you to tutor them in <strong>{{ request.proficiency }}</strong>.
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
                  <span v-if="item.takenBy" class="muted"> · {{ item.takenBy }} has it</span>
                  <button
                    v-else
                    type="button"
                    class="small found-take"
                    :disabled="!ready || waiting || tooHeavy(item)"
                    @click="take(place, item.id)"
                  >
                    {{ tooHeavy(item) ? 'Too heavy for you' : 'Take it' }}
                  </button>
                </li>
              </ul>
              <div class="row">
                <HowLong label="Explore" :max="left" :disabled="!canAct || place.done" @go="(units) => explore(place, units)" />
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
                <p v-if="thing.spells.length" class="small">
                  You can learn {{ thing.spells.map((id) => nameOf('spells', id)).join(', ') }} from it: see Spells.
                </p>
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
              <HowLong
                label="Train"
                :max="left"
                :disabled="!canAct || !toTrain || !trainStat || !!trainProblem"
                @go="(units) => train(toTrain, trainStat, units)"
              />
            </div>
          </div>

          <div class="panel stack">
            <h2>Be tutored</h2>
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
            <div class="row wrap">
              <label class="grow">
                Who
                <select v-model="healTarget">
                  <option value="">Yourself</option>
                  <option v-for="member in info.party" :key="member.id" :value="member.id">{{ member.name }}</option>
                </select>
              </label>
              <KitPicker v-if="medicine > 0" v-model="healKit" :kits="kits" class="grow" />
            </div>
            <div class="row wrap">
              <HowLong
                :label="`Heal with Medicine ${medicine}`"
                :max="healTarget ? 1 : left"
                :disabled="!canAct || medicine === 0 || healed"
                @go="(units) => heal(healTarget || null, 'medicine', units, healKit)"
              />
              <HowLong v-if="!healTarget" label="Rest" :max="left" :disabled="!canAct || healed" @go="(units) => heal(null, 'rest', units)" />
            </div>
          </div>

          <div class="panel stack">
            <div class="panel-head">
              <h2>Treat severe wounds</h2>
              <span v-if="condition" class="muted small">
                Yours: {{ condition.severe.length ? condition.severe.map((w) => w.severity).join(', ') : 'none' }}
              </span>
            </div>
            <div class="row wrap">
              <label class="grow">
                Whose
                <select v-model="treatTarget">
                  <option value="">Your own</option>
                  <option v-for="member in info.party" :key="member.id" :value="member.id">{{ member.name }}'s</option>
                </select>
              </label>
              <KitPicker v-if="medicine > 0" v-model="treatKit" :kits="kits" class="grow" />
            </div>
            <div class="row">
              <HowLong
                label="Treat"
                :max="treatTarget ? 1 : left"
                :disabled="!canAct || medicine === 0 || treated"
                @go="(units) => treat(treatTarget || null, units, treatKit)"
              />
            </div>
            <p v-if="medicine === 0" class="muted small">With Medicine 0 you can't treat wounds.</p>
          </div>
        </div>

        <!-- Spells -->
        <div v-else-if="tab === 'spells'" class="stack" role="tabpanel">
          <div class="panel stack">
            <h2>Learn a spell</h2>
            <p v-if="learnable.length === 0" class="muted">Nothing to learn here right now.</p>
            <div v-for="spell in learnable" :key="spell.id" class="downtime-card stack">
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
                <HowLong
                  label="Learn"
                  :max="Math.min(left, spell.learnTime - spell.progress)"
                  :start="spell.learnTime - spell.progress"
                  :disabled="!canAct || !!spell.cant"
                  @go="(units) => learn(spell.id, units)"
                />
              </div>
            </div>
          </div>

          <div class="panel stack">
            <div class="panel-head">
              <h2>Prepared spells</h2>
              <span class="muted small">{{ prepared.length }} of {{ sheet.spellSlots }}</span>
            </div>
            <p v-if="known.length === 0" class="muted">You don't know any spells yet.</p>
            <label v-for="id in known" :key="id" class="inline">
              <input type="checkbox" :checked="prepared.includes(id)" @change="togglePrepared(id)" />
              {{ nameOf('spells', id) }}
              <span v-if="missingFor(id)" class="muted small">({{ missingFor(id) }})</span>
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
