<script setup lang="ts">
import { computed, ref } from 'vue'
import HelpButton from '@/components/shared/HelpButton.vue'
import { useCampaigns, type Campaign } from '@/logic/campaign/campaigns'
import { newId } from '@/logic/character/character'
import { describeStudyCheck } from '@/data/items'
import { describeLink, describeUnits, foundStudies, fullyExplored, newPlan, studyableThings, type DowntimePlan } from '@/logic/downtime/downtime'

// Downtime: one planned downtime, for the GM: how long it lasts, and which places and things to study are in it (items
// and weapons from the data). The GM starts it from the campaign's lobby. What the party found exploring that can be
// studied is added when it starts.

const props = defineProps<{ campaign: Campaign; planId: string | null }>()
const emit = defineEmits<{ close: [] }>()

const { savePlan, removePlan } = useCampaigns()

const existing = props.planId ? props.campaign.downtime.plans.find((p) => p.id === props.planId) : undefined
const draft = ref<DowntimePlan>(existing ? (JSON.parse(JSON.stringify(existing)) as DowntimePlan) : newPlan(newId()))

const saved = computed(() => props.campaign.downtime.plans.find((p) => p.id === draft.value.id))
const unsaved = computed(() => !saved.value || JSON.stringify(saved.value) !== JSON.stringify(draft.value))

const places = computed(() => [...props.campaign.downtime.places].sort((a, b) => a.name.localeCompare(b.name)))
const studies = computed(() => studyableThings())
const found = computed(() => foundStudies(props.campaign.downtime))
/** Picked before, but not in the data any more (or with nothing to study now): to take off. */
const gone = computed(() => draft.value.studies.filter((key) => !studies.value.some((thing) => thing.key === key)))

function toggle(list: 'places' | 'studies', id: string) {
  const ids = draft.value[list]
  draft.value[list] = ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]
}

function save() {
  draft.value.name = draft.value.name.trim()
  draft.value.units = Math.max(1, Math.round(Number(draft.value.units) || 1))
  savePlan(props.campaign.id, draft.value)
}

function close() {
  if (unsaved.value && !confirm('Leave without saving your changes?')) return
  emit('close')
}

function deletePlan() {
  if (saved.value) {
    if (!confirm(`Delete ${draft.value.name || 'this downtime'}? Its places and things to study stay.`)) return
    removePlan(props.campaign.id, draft.value.id)
  }
  emit('close')
}
</script>

<template>
  <form class="stack" @submit.prevent="save">
    <div class="row between wrap">
      <button type="button" @click="close">← Downtime</button>
      <span class="muted small">{{ unsaved ? 'Not saved' : 'Saved' }}</span>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>{{ draft.name || 'New downtime' }}</h2>
      </div>
      <HelpButton title="Planning a downtime">
        <p>
          Plan how long it lasts and what there is to explore and study. Start it from the campaign's lobby, during
          the session: you can still change it there before you start.
        </p>
        <p>Players get one time unit per 15 minutes of downtime. Every action costs one.</p>
      </HelpButton>
      <div class="row wrap">
        <label class="grow">
          Name
          <input v-model="draft.name" maxlength="80" placeholder="A night at the inn" />
        </label>
        <label>
          Time units each
          <input v-model.number="draft.units" type="number" min="1" max="200" class="narrow" />
        </label>
      </div>
      <p class="muted small">{{ describeUnits(Math.max(1, Math.round(Number(draft.units) || 1))) }} for each adventurer.</p>
    </div>

    <div class="panel stack">
      <h2>Places to explore</h2>
      <p v-if="places.length === 0" class="muted small">None yet: make them on the Downtime tab.</p>
      <label v-for="place in places" :key="place.id" class="inline">
        <input type="checkbox" :checked="draft.places.includes(place.id)" @change="toggle('places', place.id)" />
        {{ place.name || 'Untitled' }}
        <span v-if="fullyExplored(place)" class="muted small">(fully explored)</span>
      </label>
    </div>

    <div class="panel stack">
      <h2>Things to study</h2>
      <p class="muted small">
        Items and weapons that can be studied. What the party found exploring is added when it starts.
      </p>
      <p v-if="studies.length === 0" class="muted small">None in the game's data or the campaign's homebrew.</p>
      <label v-for="thing in studies" :key="thing.key" class="inline">
        <input type="checkbox" :checked="draft.studies.includes(thing.key)" @change="toggle('studies', thing.key)" />
        {{ thing.name }}
        <span class="muted small">
          ({{ thing.kind === 'weapon' ? 'weapon' : 'item' }}, {{ describeStudyCheck(thing.study) }}{{ found.includes(thing.key) ? ', found' : '' }})
        </span>
      </label>
      <label v-for="key in gone" :key="key" class="inline">
        <input type="checkbox" checked @change="toggle('studies', key)" />
        <span class="error">{{ describeLink(key) }}: nothing to study</span>
      </label>
    </div>

    <div class="panel stack">
      <label>
        Notes
        <textarea v-model="draft.notes" rows="3" placeholder="For you: what happens meanwhile, who they might meet" />
      </label>
    </div>

    <div class="row between wrap">
      <button type="submit" class="primary" :disabled="!draft.name.trim() || !unsaved">Save</button>
      <button type="button" class="danger" @click="deletePlan">{{ saved ? 'Delete' : 'Discard' }}</button>
    </div>
  </form>
</template>
