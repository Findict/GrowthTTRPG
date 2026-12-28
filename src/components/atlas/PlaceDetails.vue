<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { culturesIn, findAtlasPlace, isCulture, PLACES, type Place } from '@/data/atlas'

// What there is to know about a place on the globe: a short text, facts, its note in the rules, and what's in it.

const props = defineProps<{ place: Place }>()
const emit = defineEmits<{ select: [id: string | null] }>()

const KINDS = { continent: 'Continent', region: 'Region', area: 'Area', city: 'City', village: 'Village', ocean: 'Ocean', water: 'Water', place: 'Place', culture: 'Culture' }

const partOf = computed(() => findAtlasPlace(props.place.in))
const inside = computed(() => PLACES.filter((other) => other.in === props.place.id))
const culture = computed(() => (isCulture(props.place) ? props.place : undefined))
const lives = computed(() =>
  Object.entries(culture.value?.lives ?? {}).flatMap(([id, percent]) => {
    const region = findAtlasPlace(id)
    return region ? [{ region, percent }] : []
  }),
)
const cultures = computed(() => (props.place.kind === 'region' || props.place.kind === 'continent' ? culturesIn(props.place) : []))

// A culture's note is that of its species, with all its starting values: a link to it is enough.
const speciesNote = ref('')
// Its note, once something is written in it. The notes are a file of their own, loaded when the first place is opened.
const note = ref('')
watch(
  () => props.place,
  async (place) => {
    note.value = ''
    speciesNote.value = ''
    if (!place.note) return
    const { findNote, renderNote } = await import('@/logic/rules/rulesDocs')
    const found = findNote(place.note)
    if (isCulture(place)) {
      if (found && place === props.place) speciesNote.value = `../#rules/${encodeURIComponent(found.path)}`
      return
    }
    // Its links go to the rules, on the app's own page.
    if (found?.text.trim() && place === props.place) note.value = renderNote(found).replaceAll('href="#rules/', 'href="../#rules/')
  },
  { immediate: true },
)
</script>

<template>
  <article class="panel stack atlas-details" aria-live="polite">
    <div class="row between">
      <span class="muted small">
        {{ KINDS[place.kind] }}
        <template v-if="partOf">
          in <button type="button" class="link-button" @click="emit('select', partOf.id)">{{ partOf.name }}</button>
        </template>
      </span>
      <button type="button" class="small" aria-label="Close" @click="emit('select', null)">✕</button>
    </div>
    <h2>{{ place.name }}</h2>
    <p v-if="place.summary">{{ place.summary }}</p>
    <dl v-if="culture" class="atlas-facts">
      <dt>Species</dt>
      <dd>
        <a v-if="speciesNote" :href="speciesNote">{{ culture.species }}</a>
        <template v-else>{{ culture.species ?? 'Not in the rules yet' }}</template>
      </dd>
      <dt>Lives in</dt>
      <dd>
        <div v-for="{ region, percent } in lives" :key="region.id">
          <button type="button" class="link-button" @click="emit('select', region.id)">{{ region.name }}</button> ({{ percent }}% of its land)
        </div>
      </dd>
    </dl>
    <dl v-else class="atlas-facts">
      <template v-for="(value, fact) in place.facts" :key="fact">
        <dt>{{ fact }}</dt>
        <dd>{{ value }}</dd>
      </template>
    </dl>
    <!-- Our own notes, made safe by the renderer -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div v-if="note" class="rules-note atlas-note" v-html="note" />
    <div v-if="inside.length">
      <h3>In {{ place.name }}</h3>
      <ul class="atlas-inside">
        <li v-for="other in inside" :key="other.id">
          <button type="button" class="link-button" @click="emit('select', other.id)">{{ other.name }}</button>
        </li>
      </ul>
    </div>
    <div v-if="cultures.length">
      <h3>Who lives here</h3>
      <ul class="atlas-cultures">
        <li v-for="other in cultures" :key="other.id">
          <i :style="{ background: other.color }" aria-hidden="true" />
          <button type="button" class="link-button" @click="emit('select', other.id)">{{ other.name }}</button>
          <span v-if="other.species" class="muted small">{{ other.species }}</span>
          <span v-if="place.kind === 'region'" class="muted small atlas-share">{{ other.lives[place.id] }}%</span>
        </li>
      </ul>
    </div>
  </article>
</template>
