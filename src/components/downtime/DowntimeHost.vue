<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import { newId } from '@/logic/character/character'
import { describeStudyCheck } from '@/data/items'
import {
  carriedStudies,
  describeLength,
  describeUnits,
  findStudyThing,
  foundItems,
  foundStudies,
  fullyExplored,
  studyableThings,
  unitsLeft,
  type RunningDowntime,
  type StudyThing,
} from '@/logic/downtime/downtime'
import { hosted } from '@/logic/lobby/hostState'
import { describeClock } from '@/logic/shared/time'

// Downtime in the GM's lobby: start one (from a plan, or set up on the spot), and follow it while players spend their
// time units: who has how many left, the places explored, and what everyone did. The GM can give or take time units.

const props = defineProps<{ campaign: Campaign }>()
const emit = defineEmits<{ prepare: [] }>()

const { setRunning, changeDowntime } = useCampaigns()

const downtime = computed(() => props.campaign.downtime)
const running = computed(() => downtime.value.running)

const byName = <T extends { name: string }>(list: T[]) => [...list].sort((a, b) => a.name.localeCompare(b.name))
const plans = computed(() => byName(downtime.value.plans))
const places = computed(() => byName(downtime.value.places))
/** Items and weapons in the data that can be studied. */
const studies = computed(() => studyableThings())
/** What the party found exploring or carries that can be studied: they have it, so it's in by default. */
const found = computed(() => {
  const brought = hosted.value?.players.flatMap((player) => (player.characterId ? [player.characterId] : [])) ?? []
  const characters = props.campaign.characters.map((copy) => copy.character).filter(({ id }) => brought.includes(id))
  return [...new Set([...foundStudies(downtime.value), ...carriedStudies(characters)])]
})

// ---------- Starting one ----------

const setup = reactive({ planId: '', name: '', units: 8, places: [] as string[], studies: [...found.value] })

function fromPlan(event: Event) {
  const plan = plans.value.find((p) => p.id === (event.target as HTMLSelectElement).value)
  setup.planId = plan?.id ?? ''
  if (!plan) return
  setup.name = plan.name
  setup.units = plan.units
  setup.places = [...plan.places]
  setup.studies = [...new Set([...plan.studies, ...found.value])]
}

function toggle(list: 'places' | 'studies', id: string) {
  setup[list] = setup[list].includes(id) ? setup[list].filter((other) => other !== id) : [...setup[list], id]
}

const unitsToStart = computed(() => Math.min(200, Math.max(1, Math.round(Number(setup.units) || 1))))

function start() {
  const started: RunningDowntime = {
    id: newId(),
    name: setup.name.trim() || 'Downtime',
    units: unitsToStart.value,
    left: {},
    places: setup.places.filter((id) => places.value.some((p) => p.id === id)),
    studies: setup.studies.filter((key) => studies.value.some((thing) => thing.key === key)),
    log: [],
    tutoring: [],
    care: [],
    startedAt: new Date().toISOString(),
  }
  setRunning(props.campaign.id, started)
}

// ---------- While it's going on ----------

/** The characters in it: brought by players in the lobby now, and anyone who spent time units already. */
const characters = computed(() => {
  const now = running.value
  if (!now) return []
  const ids = new Set([
    ...(hosted.value?.players.filter((p) => p.characterId).map((p) => p.characterId as string) ?? []),
    ...Object.keys(now.left),
  ])
  return [...ids].map((id) => {
    const player = hosted.value?.players.find((p) => p.characterId === id)
    const copy = props.campaign.characters.find((c) => c.character.id === id)
    return {
      id,
      name: copy?.character.name || 'Unnamed',
      player: player?.name ?? '',
      connected: player?.connected ?? false,
      left: unitsLeft(now, id),
    }
  })
})

const shownPlaces = computed(() =>
  (running.value?.places ?? [])
    .map((id) => downtime.value.places.find((p) => p.id === id))
    .filter((p) => p !== undefined),
)
const shownStudies = computed(() =>
  (running.value?.studies ?? []).map(findStudyThing).filter((thing): thing is StudyThing => thing !== null),
)
const studiedCount = (thing: StudyThing) => downtime.value.studied[thing.key]?.length ?? 0
const openRequests = computed(() => running.value?.tutoring.filter((r) => r.state === 'asked') ?? [])
const log = computed(() => [...(running.value?.log ?? [])].reverse())
const showAllLog = ref(false)

function giveUnits(characterId: string, change: number) {
  changeDowntime(props.campaign.id, (d) => {
    if (!d.running) return
    d.running.left[characterId] = Math.max(0, unitsLeft(d.running, characterId) + change)
  })
}

function end() {
  if (!confirm('End the downtime? Time units left are lost. Progress exploring and what was studied are kept.')) return
  setRunning(props.campaign.id, null)
}
</script>

<template>
  <div class="panel stack downtime-host">
    <div class="panel-head">
      <h2>Downtime</h2>
      <span v-if="running" class="muted small">{{ running.name }} · {{ describeUnits(running.units) }} each</span>
    </div>
    <HelpButton title="Downtime in the lobby">
      <p>
        Start a downtime, and every player gets the time units on their screen, for the character they brought. Each
        action costs one: exploring, studying, training, tutoring, healing, treating wounds, learning a spell, or
        changing their prepared spells. Their dice are rolled on their own screens.
      </p>
      <p>
        Exploring is for the whole party: its progress is kept in the campaign, also after the downtime. Plan downtimes,
        places and things to study on the campaign's Downtime tab.
      </p>
    </HelpButton>

    <!-- Starting one -->
    <template v-if="!running">
      <div class="row wrap">
        <label class="grow">
          From a plan
          <select :value="setup.planId" @change="fromPlan">
            <option value="">{{ plans.length ? 'Set one up here' : 'No plans: set one up here' }}</option>
            <option v-for="plan in plans" :key="plan.id" :value="plan.id">{{ plan.name || 'Untitled' }}</option>
          </select>
        </label>
      </div>
      <div class="row wrap">
        <label class="grow">
          Name
          <input v-model="setup.name" maxlength="80" placeholder="A night at the inn" />
        </label>
        <label>
          Time units each ({{ describeLength(unitsToStart) }})
          <input v-model.number="setup.units" type="number" min="1" max="200" class="narrow" />
        </label>
      </div>
      <div class="two-columns">
        <fieldset class="stack">
          <legend>Places to explore</legend>
          <p v-if="places.length === 0" class="muted small">None yet.</p>
          <label v-for="place in places" :key="place.id" class="inline">
            <input type="checkbox" :checked="setup.places.includes(place.id)" @change="toggle('places', place.id)" />
            {{ place.name || 'Untitled' }}
            <span v-if="fullyExplored(place)" class="muted small">(fully explored)</span>
          </label>
        </fieldset>
        <fieldset class="stack">
          <legend>Things to study</legend>
          <p v-if="studies.length === 0" class="muted small">None in the data.</p>
          <label v-for="thing in studies" :key="thing.key" class="inline">
            <input type="checkbox" :checked="setup.studies.includes(thing.key)" @change="toggle('studies', thing.key)" />
            {{ thing.name }}
            <span v-if="found.includes(thing.key)" class="muted small">(they have it)</span>
          </label>
        </fieldset>
      </div>
      <div class="row between wrap">
        <button type="button" class="primary" @click="start">Start the downtime</button>
        <button type="button" class="small" @click="emit('prepare')">Prepare places and plans</button>
      </div>
    </template>

    <!-- Going on -->
    <template v-else>
      <h3>Time units left</h3>
      <p v-if="characters.length === 0" class="muted small">Nobody has brought a character yet.</p>
      <ul class="downtime-people">
        <li v-for="c in characters" :key="c.id" class="row between wrap">
          <span>
            <strong>{{ c.name }}</strong>
            <span v-if="c.player" class="muted small"> · {{ c.player }}</span>
            <span v-if="!c.connected" class="muted small"> · not in the lobby</span>
          </span>
          <span class="row tight">
            <button type="button" class="small" :aria-label="`Take a time unit from ${c.name}`" :disabled="c.left === 0" @click="giveUnits(c.id, -1)">−</button>
            <strong class="downtime-left">{{ c.left }}</strong>
            <span v-if="c.left <= running.units" class="muted small">of {{ running.units }}</span>
            <button type="button" class="small" :aria-label="`Give ${c.name} a time unit`" @click="giveUnits(c.id, 1)">+</button>
          </span>
        </li>
      </ul>

      <template v-if="shownPlaces.length">
        <h3>Places</h3>
        <ul class="downtime-people">
          <li v-for="place in shownPlaces" :key="place.id" class="stack">
            <span class="row between wrap">
              <strong>{{ place.name }}</strong>
              <span class="muted small">
                {{ fullyExplored(place) ? 'Fully explored' : `${place.progress} points` }} ·
                {{ foundItems(place).length }} of {{ place.items.length }} found
              </span>
            </span>
            <span v-if="foundItems(place).length" class="small">
              Found: {{ foundItems(place).map((i) => (i.takenBy ? `${i.name} (${i.takenBy} has it)` : i.name)).join(', ') }}
            </span>
          </li>
        </ul>
      </template>

      <template v-if="shownStudies.length">
        <h3>To study</h3>
        <ul class="downtime-people">
          <li v-for="thing in shownStudies" :key="thing.key" class="row between wrap">
            <strong>{{ thing.name }}</strong>
            <span class="muted small">{{ describeStudyCheck(thing.study) }} · studied by {{ studiedCount(thing) }}</span>
          </li>
        </ul>
      </template>

      <p v-for="r in openRequests" :key="r.id" class="small">
        {{ r.studentName }} asked {{ r.tutorName }} to tutor them in {{ r.proficiency }}: waiting for {{ r.tutorName }}.
      </p>

      <h3>What they did</h3>
      <p v-if="log.length === 0" class="muted small">Nothing yet.</p>
      <ul class="downtime-log small">
        <li v-for="entry in showAllLog ? log : log.slice(0, 12)" :key="entry.id">
          <span class="muted">{{ describeClock(entry.at) }}</span> <strong>{{ entry.characterName }}</strong>: {{ entry.text }}
        </li>
      </ul>
      <button v-if="log.length > 12" type="button" class="small" @click="showAllLog = !showAllLog">
        {{ showAllLog ? 'Show less' : `Show all ${log.length}` }}
      </button>

      <div class="row between wrap">
        <button type="button" class="small" @click="emit('prepare')">Places and plans</button>
        <button type="button" class="danger" @click="end">End the downtime</button>
      </div>
    </template>
  </div>
</template>
