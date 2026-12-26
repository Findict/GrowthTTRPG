<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { findAtlasPlace, PLACES, type Place } from '@/data/atlas'

// What there is to know about a place on the globe: a short text, facts, its note in the rules, and what's in it.

const props = defineProps<{ place: Place }>()
const emit = defineEmits<{ select: [id: string | null] }>()

const KINDS = { continent: 'Continent', region: 'Region', place: 'Place' }

const partOf = computed(() => findAtlasPlace(props.place.in))
const inside = computed(() => PLACES.filter((other) => other.in === props.place.id))

// Its note, once something is written in it. The notes are a file of their own, loaded when the first place is opened.
const note = ref('')
watch(
  () => props.place,
  async (place) => {
    note.value = ''
    if (!place.note) return
    const { findNote, renderNote } = await import('@/logic/rules/rulesDocs')
    const found = findNote(place.note)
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
    <p>{{ place.summary }}</p>
    <dl class="atlas-facts">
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
  </article>
</template>
