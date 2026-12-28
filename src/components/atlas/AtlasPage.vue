<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { CULTURES, findAtlasPlace, isCulture, PLACES, type Place } from '@/data/atlas'
import { MAX_ALTITUDE, type View } from '@/logic/atlas/camera'
import GlobeView from './GlobeView.vue'
import PlaceDetails from './PlaceDetails.vue'
import PlaceIcon from './PlaceIcon.vue'

// The atlas, a page of its own (atlas/index.html): the globe of Myrria, a list of its places, and what's known about the
// one that's open. That one is in the address, so a link to it can be shared.

const fromAddress = () => findAtlasPlace(decodeURIComponent(location.hash.slice(1)))?.id ?? null
const selected = ref<string | null>(fromAddress())
const place = computed(() => findAtlasPlace(selected.value))
const globe = ref<InstanceType<typeof GlobeView>>()
const listOpen = ref(false)
const measuring = ref(false)
/** Whether the land is coloured by who lives there, with their names on it. */
const cultures = ref(isCulture(place.value))
/** Whether it has lines of equal height. */
const heights = ref(false)
const shown = computed(() => (cultures.value ? [...PLACES, ...CULTURES] : PLACES))

/** How close to look at one. */
const ALTITUDES = { continent: 1.7, region: 1, area: 0.2, culture: 0.7, city: 0.012, village: 0.006, ocean: 1.9, water: 0.3, place: 0.45 }
const viewOf = ({ lat, lon, kind }: Place): View => ({ lat, lon, altitude: ALTITUDES[kind] })
const start: View = place.value ? viewOf(place.value) : { lat: 8, lon: 10, altitude: MAX_ALTITUDE }

function select(id: string | null) {
  selected.value = id
  if (id) listOpen.value = false
  if (isCulture(place.value)) cultures.value = true
  history.replaceState(null, '', id ? `#${id}` : location.pathname + location.search)
  // From the list, or a link in the details: it may be on the other side.
  if (place.value) globe.value?.flyTo(viewOf(place.value))
}

/** Each continent with its regions, then the other regions. */
const groups = [
  ...PLACES.filter(({ kind }) => kind === 'continent').map((continent) => ({
    title: continent.name,
    places: PLACES.filter((other) => other.id === continent.id || other.in === continent.id),
  })),
  { title: 'Other regions', places: PLACES.filter((other) => other.kind === 'region' && !other.in) },
  { title: 'Cities', places: PLACES.filter(({ kind }) => kind === 'city') },
  { title: 'Villages', places: PLACES.filter(({ kind }) => kind === 'village') },
  { title: 'Waters', places: PLACES.filter(({ kind }) => kind === 'ocean' || kind === 'water') },
  { title: 'Places', places: PLACES.filter(({ kind }) => kind === 'place' || kind === 'area') },
]

const onAddress = () => void nextTick(() => select(fromAddress()))
const onKey = (event: KeyboardEvent) => {
  if (event.key === 'Escape') select(null)
}
onMounted(() => {
  window.addEventListener('hashchange', onAddress)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', onAddress)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div class="atlas">
    <header class="topbar">
      <a class="brand" href="../">Growth</a>
      <span class="muted">Atlas</span>
      <a class="topbar-rules" href="../#rules/Overview">Rules</a>
    </header>
    <main class="atlas-main">
      <GlobeView ref="globe" v-model:measuring="measuring" :places="shown" :selected="selected" :start="start" :cultures="cultures" :heights="heights" @select="select" />
      <nav class="atlas-list" aria-label="Places">
        <div class="row">
          <button type="button" :aria-expanded="listOpen" @click="listOpen = !listOpen">Places</button>
          <button type="button" class="atlas-layer" :aria-pressed="cultures" @click="cultures = !cultures">Cultures</button>
          <button type="button" class="atlas-layer" :aria-pressed="heights" @click="heights = !heights">Heights</button>
        </div>
        <div v-if="listOpen" class="panel stack">
          <div v-for="group in groups" :key="group.title">
            <h3>{{ group.title }}</h3>
            <ul>
              <li v-for="other in group.places" :key="other.id">
                <button type="button" class="link-button" :aria-current="other.id === selected" @click="select(other.id)">
                  <PlaceIcon v-if="other.icon" :icon="other.icon" />{{ other.kind === 'continent' ? 'The whole continent' : other.name }}
                </button>
              </li>
            </ul>
          </div>
        </div>
      </nav>
      <PlaceDetails v-if="place && !measuring" :place="place" @select="select" />
    </main>
  </div>
</template>
