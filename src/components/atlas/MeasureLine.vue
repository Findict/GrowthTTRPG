<script setup lang="ts">
import { computed, ref } from 'vue'
import { placeAt, project, type Size, type View } from '@/logic/atlas/camera'
import type { LatLon } from '@/logic/atlas/healpix'
import { distanceText, halfway, legsOf, lineOnScreen } from '@/logic/atlas/measure'

// The line that's being measured, over the globe. Its points can be dragged, and so can the small ones halfway between two of
// them: that makes a new point there.

const props = defineProps<{ view: View; size: Size }>()
const points = defineModel<LatLon[]>('points', { required: true })
/** The point that was clicked last, to remove it. */
const active = defineModel<number | null>('active', { required: true })

const root = ref<SVGSVGElement>()

const path = computed(() =>
  points.value
    .slice(1)
    .flatMap((to, i) => lineOnScreen(props.view, props.size, points.value[i], to))
    .map((line) => `M${line.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}`)
    .join(''),
)
const spots = computed(() => points.value.map((point) => project(props.view, props.size, point)))
const legs = computed(() => legsOf(points.value))
const middles = computed(() =>
  points.value.slice(1).map((to, i) => {
    const [a, b] = [spots.value[i], spots.value[i + 1]]
    // Too close together, it would be in the way.
    if (a && b && Math.hypot(a.x - b.x, a.y - b.y) < 60) return null
    return project(props.view, props.size, halfway(points.value[i], to))
  }),
)

function insert(leg: number) {
  const next = [...points.value]
  next.splice(leg + 1, 0, halfway(next[leg], next[leg + 1]))
  points.value = next
  active.value = leg + 1
}
function remove(n: number) {
  points.value = points.value.filter((_, i) => i !== n)
  active.value = null
}

// ---------- Dragging ----------

let held: { point: number; leg: number | null; x: number; y: number; moved: boolean } | null = null
let dragged = false

function onDown(event: PointerEvent, point: number, leg: number | null) {
  if (event.button !== 0) return
  dragged = false
  held = { point, leg, x: event.clientX, y: event.clientY, moved: false }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function onMove(event: PointerEvent) {
  if (!held) return
  if (!held.moved) {
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < 4) return
    held.moved = dragged = true
    // The new point is only in the list after this: it moves along from the next event on.
    if (held.leg !== null) return insert(held.leg)
  }
  const { left, top } = root.value!.getBoundingClientRect()
  const place = placeAt(props.view, props.size, event.clientX - left, event.clientY - top)
  const { point } = held
  if (!place) return
  points.value = points.value.map((old, i) => (i === point ? place : old))
  active.value = point
}
const onUp = () => (held = null)

/** Not after dragging it. */
function onClick(does: () => void) {
  if (!dragged) does()
  dragged = false
}
</script>

<template>
  <svg ref="root" class="measure-line" aria-hidden="true">
    <path :d="path" class="under" />
    <path :d="path" />
  </svg>
  <template v-for="(at, leg) in middles" :key="leg">
    <button
      v-if="at"
      type="button"
      class="measure-point is-between"
      :style="{ transform: `translate(${at.x}px, ${at.y}px)` }"
      :aria-label="`Add a point between ${leg + 1} and ${leg + 2}`"
      title="Drag to add a point here"
      @pointerdown="onDown($event, leg + 1, leg)"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @click="onClick(() => insert(leg))"
    >
      <span v-if="legs.length > 1" class="measure-leg">{{ distanceText(legs[leg]) }}</span>
    </button>
  </template>
  <template v-for="(at, n) in spots" :key="n">
    <button
      v-if="at"
      type="button"
      class="measure-point"
      :class="{ active: n === active }"
      :style="{ transform: `translate(${at.x}px, ${at.y}px)` }"
      :aria-label="`Point ${n + 1}`"
      :aria-pressed="n === active"
      title="Drag to move, or click to select"
      @pointerdown="onDown($event, n, null)"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @click="onClick(() => (active = n === active ? null : n))"
      @keydown.delete.prevent="remove(n)"
    >
      <span>{{ n + 1 }}</span>
    </button>
  </template>
</template>
