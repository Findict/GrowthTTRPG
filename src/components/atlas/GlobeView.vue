<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { Place } from '@/data/atlas'
import { between, clampView, drag, WHOLE, zoom, type Size, type View } from '@/logic/atlas/camera'
import { createGlobe, type Globe } from '@/logic/atlas/globe'
import type { LatLon } from '@/logic/atlas/healpix'
import { labelsFor } from '@/logic/atlas/labels'

// The globe itself: turning it by dragging, zooming with the wheel, two fingers, the buttons or the keyboard, and the names
// and pins on it. Those are buttons over the drawing, so they work with a keyboard and a screen reader too.

const props = defineProps<{ places: readonly Place[]; selected: string | null; start: View }>()
const emit = defineEmits<{ select: [id: string | null] }>()

/** Next to the page, in the site (public/atlas). */
const FOLDER = 'tiles/'

const box = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const size = ref<Size>({ width: 0, height: 0 })
const view = shallowRef<View>(clampView(props.start))
const problem = ref('')
let globe: Globe | null = null

const labels = computed(() => (size.value.width ? labelsFor(props.places, view.value, size.value, props.selected) : []))

function look(next: View) {
  view.value = next
  globe?.show(next)
}

// ---------- Flying to a place ----------

let flight = 0
function stop() {
  cancelAnimationFrame(flight)
}
function flyTo(to: Partial<View>) {
  stop()
  const from = view.value
  const target = clampView({ ...from, ...to })
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return look(target)
  const began = performance.now()
  const step = (now: number) => {
    const part = Math.min(1, Math.max(0, (now - began) / 900))
    look(between(from, target, part))
    if (part < 1) flight = requestAnimationFrame(step)
  }
  flight = requestAnimationFrame(step)
}
defineExpose({ flyTo })

// ---------- Mouse, fingers and keyboard ----------

interface Finger {
  x: number
  y: number
}
const fingers = new Map<number, Finger>()
/** Moved since it was pressed: then it isn't a click. */
let moved = 0

function pointOf(event: MouseEvent): Finger {
  const { left, top } = box.value!.getBoundingClientRect()
  return { x: event.clientX - left, y: event.clientY - top }
}
const middleOf = (all: Finger[]): Finger => ({
  x: all.reduce((sum, { x }) => sum + x, 0) / all.length,
  y: all.reduce((sum, { y }) => sum + y, 0) / all.length,
})
const spread = ([a, b]: Finger[]) => Math.hypot(a.x - b.x, a.y - b.y)

function onDown(event: PointerEvent) {
  if (event.button !== 0 || fingers.size >= 2) return
  stop()
  if (fingers.size === 0) moved = 0
  fingers.set(event.pointerId, pointOf(event))
  canvas.value!.setPointerCapture(event.pointerId)
}
function onMove(event: PointerEvent) {
  const last = fingers.get(event.pointerId)
  if (!last) return
  const before = [...fingers.values()]
  const now = pointOf(event)
  moved += Math.hypot(now.x - last.x, now.y - last.y)
  fingers.set(event.pointerId, now)
  const after = [...fingers.values()]
  let next = drag(view.value, size.value, middleOf(before), middleOf(after))
  if (after.length === 2 && spread(before) > 0) next = zoom(next, size.value, spread(after) / spread(before), middleOf(after))
  look(next)
}
function onUp(event: PointerEvent) {
  if (!fingers.delete(event.pointerId)) return
  // A click next to the names and pins.
  if (event.type === 'pointerup' && fingers.size === 0 && moved < 5) emit('select', null)
}
function onWheel(event: WheelEvent) {
  stop()
  // Lines or pages in some browsers, rather than pixels.
  const pixels = event.deltaY * (event.deltaMode === 1 ? 30 : event.deltaMode === 2 ? 300 : 1)
  look(zoom(view.value, size.value, Math.exp(-Math.max(-200, Math.min(200, pixels)) * 0.0016), pointOf(event)))
}

const zoomBy = (times: number) => flyTo({ altitude: view.value.altitude / times })

function onKey(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const { lat, lon, altitude } = view.value
  const step = altitude * 12
  switch (event.key) {
    case 'ArrowUp':
      return void (event.preventDefault(), flyTo({ lat: lat + step }))
    case 'ArrowDown':
      return void (event.preventDefault(), flyTo({ lat: lat - step }))
    case 'ArrowLeft':
      return void (event.preventDefault(), flyTo({ lon: lon - step }))
    case 'ArrowRight':
      return void (event.preventDefault(), flyTo({ lon: lon + step }))
    case '+':
    case '=':
      return zoomBy(1.5)
    case '-':
      return zoomBy(1 / 1.5)
  }
}

// ---------- The drawing ----------

const sizes = new ResizeObserver(() => {
  if (!box.value) return
  size.value = { width: box.value.clientWidth, height: box.value.clientHeight }
  globe?.show(view.value)
})

onMounted(async () => {
  sizes.observe(box.value!)
  globe = createGlobe(canvas.value!, FOLDER, () => (problem.value = "Some of the map couldn't be loaded. Reload the page to try again."))
  if (!globe) {
    problem.value = "This browser can't draw the globe: it needs WebGL 2."
    return
  }
  globe.show(view.value)
  try {
    const response = await fetch('borders.json')
    if (!response.ok) throw new Error(String(response.status))
    const lines = (await response.json()) as [number, number][][]
    globe?.setBorders(lines.map((line) => line.map(([lat, lon]): LatLon => ({ lat, lon }))))
  } catch {
    problem.value = "The borders couldn't be loaded. Reload the page to try again."
  }
})
onBeforeUnmount(() => {
  stop()
  sizes.disconnect()
  globe?.dispose()
  globe = null
})
</script>

<template>
  <div ref="box" class="globe" @wheel.prevent="onWheel">
    <canvas
      ref="canvas"
      tabindex="0"
      role="application"
      aria-label="Globe of Myrria. Turn it with the arrow keys, and zoom with plus and minus."
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @keydown="onKey"
    />
    <button
      v-for="{ place, x, y } in labels"
      :key="place.id"
      type="button"
      class="globe-label"
      :class="[`is-${place.kind}`, { active: place.id === selected }]"
      :style="{ transform: `translate(${x}px, ${y}px)` }"
      @click="emit('select', place.id)"
    >
      <span><i v-if="place.kind === 'place'" class="globe-pin" aria-hidden="true" />{{ place.name }}</span>
    </button>
    <div class="globe-buttons">
      <button type="button" aria-label="Zoom in" @click="zoomBy(1.6)">+</button>
      <button type="button" aria-label="Zoom out" @click="zoomBy(1 / 1.6)">−</button>
      <button type="button" aria-label="Show the whole globe" title="The whole globe" @click="flyTo({ altitude: WHOLE })">⊙</button>
    </div>
    <p v-if="problem" class="globe-problem small" role="alert">{{ problem }}</p>
  </div>
</template>
