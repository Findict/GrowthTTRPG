<script setup lang="ts">
import { computed } from 'vue'
import { TRAVEL } from '@/data/atlas'
import type { LatLon } from '@/logic/atlas/healpix'
import { distanceText, legsOf, travelText } from '@/logic/atlas/measure'

// What was measured on the globe: how far it is, and how long it takes to get there.

const points = defineModel<LatLon[]>('points', { required: true })
const active = defineModel<number | null>('active', { required: true })
defineEmits<{ close: [] }>()

const total = computed(() => legsOf(points.value).reduce((sum, km) => sum + km, 0))

/** The one that's selected, or else the last. */
function remove() {
  const which = active.value ?? points.value.length - 1
  points.value = points.value.filter((_, i) => i !== which)
  active.value = null
}
</script>

<template>
  <section class="atlas-details panel stack" aria-label="Measuring">
    <div class="row between">
      <span class="muted small">Measuring</span>
      <button type="button" class="small" aria-label="Stop measuring" @click="$emit('close')">✕</button>
    </div>
    <template v-if="points.length > 1">
      <h2 aria-live="polite">{{ distanceText(total) }}</h2>
      <dl class="atlas-facts">
        <template v-for="way in TRAVEL" :key="way.name">
          <dt>{{ way.name }}</dt>
          <dd>{{ travelText(total, way) }}</dd>
        </template>
      </dl>
      <p class="muted small">Over good roads or open sea, in fair weather. Mountains, forests and winter take longer.</p>
    </template>
    <p>{{ points.length > 1 ? 'Click the globe to go on from the last point. Drag a point to move it, or a small one to bend the line there.' : 'Click the globe, or a name on it, for the next point.' }}</p>
    <div class="row">
      <button type="button" :disabled="!points.length" @click="remove">{{ active === null ? 'Remove last point' : `Remove point ${active + 1}` }}</button>
      <button type="button" :disabled="!points.length" @click="(points = []), (active = null)">Start over</button>
    </div>
  </section>
</template>
