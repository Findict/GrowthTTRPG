<script setup lang="ts">
import { computed, ref } from 'vue'
import DowntimePlanEditor from './DowntimePlanEditor.vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import PlaceEditor from './PlaceEditor.vue'
import { describeStudyCheck } from '@/data/items'
import { describeAmounts } from '@/data/load'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import {
  describeUnits,
  foundItems,
  foundStudies,
  fullyExplored,
  studyableThings,
  type ExplorePlace,
  type StudyThing,
} from '@/logic/downtime/downtime'
import { findHomebrew, useHomebrew, type HomebrewKind } from '@/logic/homebrew/homebrew'

// Downtime, for the GM: planned downtimes, the places to explore they're made of, and what there is to study: the
// items and weapons with a study, from the game's data and the campaign's homebrew. A downtime is started from the
// campaign's lobby (GmLobby); players spend their time units on their own screens.

const props = defineProps<{ campaign: Campaign }>()
const emit = defineEmits<{ lobby: []; homebrew: [datasetId: string, kind: HomebrewKind] }>()

const { setSettings, forgetStudied } = useCampaigns()
const { create } = useHomebrew()

/** What's open: the lists, or one plan or place (null id: a new one). */
const open = ref<{ kind: 'plan' | 'place'; id: string | null } | null>(null)

const byName = <T extends { name: string }>(list: T[]) => [...list].sort((a, b) => a.name.localeCompare(b.name))
const plans = computed(() => byName(props.campaign.downtime.plans))
const places = computed(() => byName(props.campaign.downtime.places))
const studies = computed(() => studyableThings())
const found = computed(() => foundStudies(props.campaign.downtime))
const running = computed(() => props.campaign.downtime.running)

/** "Ash, Bryn": who studied it in this campaign, by their characters' names. */
function studiedBy(thing: StudyThing): string[] {
  return (props.campaign.downtime.studied[thing.key] ?? []).map(
    (id) => props.campaign.characters.find((copy) => copy.character.id === id)?.character.name || 'Someone',
  )
}

function forget(thing: StudyThing) {
  if (confirm(`Forget who studied ${thing.name} in this campaign? They can study it again.`)) {
    forgetStudied(props.campaign.id, thing.key)
  }
}

const homebrew = computed(() => findHomebrew(props.campaign.settings.homebrew))

/** Opens the campaign's homebrew to make or change some: a new dataset for it, if it has none. */
function editHomebrew(kind: HomebrewKind) {
  let id = homebrew.value?.id
  if (!id) {
    id = create(`${props.campaign.name} homebrew`).id
    setSettings(props.campaign.id, { homebrew: id })
  }
  emit('homebrew', id, kind)
}

function describePlace(place: ExplorePlace): string {
  if (fullyExplored(place)) return 'Fully explored'
  const parts = [`${place.progress} points`, `${foundItems(place).length} of ${place.items.length} found`]
  if (place.skills.length) parts.push(place.skills.join(', '))
  return parts.join(' · ')
}
</script>

<template>
  <DowntimePlanEditor
    v-if="open?.kind === 'plan'"
    :key="`plan-${open.id}`"
    :campaign="campaign"
    :plan-id="open.id"
    @close="open = null"
  />
  <PlaceEditor
    v-else-if="open?.kind === 'place'"
    :key="`place-${open.id}`"
    :campaign="campaign"
    :place-id="open.id"
    @close="open = null"
  />

  <div v-else class="stack">
    <div v-if="running" class="draft-note small row between wrap">
      <span>
        <strong>{{ running.name || 'A downtime' }}</strong> is going on: {{ describeUnits(running.units) }} each.
      </span>
      <button type="button" class="small" @click="emit('lobby')">Open the lobby</button>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Planned downtimes</h2>
        <span class="muted small">{{ plans.length }}</span>
      </div>
      <HelpButton title="Downtime">
        <p>
          Downtime is time between adventures, when the party is safe. Players get one time unit per 15 minutes, and
          spend them on their own screens: exploring, studying, training, tutoring, healing, treating wounds, learning
          spells and changing their prepared spells. Each action costs one time unit.
        </p>
        <p>
          Plan downtimes here, with the places to explore and things to study below. Start one from the campaign's
          lobby: there you can also set one up on the spot. Exploring progress, and who studied what, are kept between
          downtimes.
        </p>
      </HelpButton>
      <p v-if="plans.length === 0" class="muted">None yet.</p>
      <ul class="character-list">
        <li v-for="plan in plans" :key="plan.id" class="copy-row">
          <button class="character-link" @click="open = { kind: 'plan', id: plan.id }">
            <strong>{{ plan.name || 'Untitled' }}</strong>
            <span class="muted small">
              {{ describeUnits(plan.units) }} · {{ plan.places.length }}
              {{ plan.places.length === 1 ? 'place' : 'places' }} · {{ plan.studies.length }}
              {{ plan.studies.length === 1 ? 'thing' : 'things' }} to study
            </span>
          </button>
        </li>
      </ul>
      <div class="row">
        <button class="primary" @click="open = { kind: 'plan', id: null }">Plan a downtime</button>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Places to explore</h2>
        <span class="muted small">{{ places.length }}</span>
      </div>
      <p v-if="places.length === 0" class="muted">None yet.</p>
      <ul class="character-list">
        <li v-for="place in places" :key="place.id" class="copy-row">
          <button class="character-link" @click="open = { kind: 'place', id: place.id }">
            <strong>{{ place.name || 'Untitled' }}</strong>
            <span class="muted small">{{ describePlace(place) }}</span>
          </button>
        </li>
      </ul>
      <div class="row">
        <button @click="open = { kind: 'place', id: null }">New place</button>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Things to study</h2>
        <span class="muted small">{{ studies.length }}</span>
      </div>
      <HelpButton title="Things to study">
        <p>
          Items and weapons that can be studied: the game's, with the campaign's homebrew on top. Put them in a
          downtime, or tie them to an item in a place to explore: once the party finds it, they can study it.
        </p>
        <p>
          Studying a weapon unlocks its actions marked ✦ for the character who studied it. Until then players see "it
          looks like there is more to learn…" on its card.
        </p>
      </HelpButton>
      <p v-if="studies.length === 0" class="muted">None in the game's data or the campaign's homebrew.</p>
      <ul class="study-list">
        <li v-for="thing in studies" :key="thing.key">
          <details>
            <summary>
              <strong>{{ thing.name }}</strong>
              <span class="muted small">
                {{ thing.kind === 'weapon' ? 'weapon' : 'item' }} · {{ describeStudyCheck(thing.study) }}
                <template v-if="found.includes(thing.key)"> · found by the party</template>
                <template v-if="studiedBy(thing).length"> · studied by {{ studiedBy(thing).join(', ') }}</template>
              </span>
            </summary>
            <div class="stack small study-details">
              <p v-if="thing.description">{{ thing.description }}</p>
              <p v-if="thing.study.reward"><strong>Passing gives:</strong> {{ thing.study.reward }}</p>
              <p v-if="Object.keys(thing.study.experience).length">
                <strong>Experience:</strong> {{ describeAmounts(thing.study.experience) }}
              </p>
              <p v-if="thing.study.spells.length"><strong>Spells to learn:</strong> {{ thing.study.spells.join(', ') }}</p>
              <p v-if="thing.hidden.length"><strong>Unlocks:</strong> {{ thing.hidden.join(', ') }}</p>
              <p v-if="thing.study.secret"><strong>Only for you:</strong> {{ thing.study.secret }}</p>
              <div v-if="studiedBy(thing).length && thing.kind === 'item'">
                <button type="button" class="small" @click="forget(thing)">Forget who studied it</button>
              </div>
              <p v-else-if="studiedBy(thing).length" class="muted">
                Who studied it keeps its actions unlocked: it's part of their character.
              </p>
            </div>
          </details>
        </li>
      </ul>
      <div class="row wrap">
        <button @click="editHomebrew('items')">
          {{ homebrew ? `Make or change items in ${homebrew.name}` : 'Make your own, in a homebrew dataset' }}
        </button>
      </div>
    </div>
  </div>
</template>
